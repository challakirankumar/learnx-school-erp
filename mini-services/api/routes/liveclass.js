// Live Classrooms — Meet/Teams-grade real-time teaching rooms.
//
// Architecture (see worklog Task 49):
//   REST commands (up)  +  SSE event stream (down)  — bun-safe, proxy-safe
//   (Caddy routes /api/* with ?XTransformPort=3001 straight to Express; SSE
//   frames are flushed immediately, X-Accel-Buffering: no).
//   Auth: Bearer token (users) or per-participant live token (guests) — the
//   browser gets a 60-second one-time SSE ticket so the bearer never appears
//   in a URL. WebRTC media is peer-to-peer full mesh; this service only
//   relays offers/answers/ICE between admitted participants.
//
// Host powers are enforced SERVER-SIDE on every command: the caller's
// participant row is re-resolved from the DB and must be role='host' — the
// host is exclusively the room creator (host_user_id). No client-claimed
// role is ever trusted. Everything else (admit/deny, remove, mute, lock,
// chat-lock, screen/presentation sync, polls, quizzes, end) is host-only.
import { Router } from "express";
import crypto from "node:crypto";
import { all, get, run, ok, fail, requireAuth, audit, int, userFromRequest } from "../lib/db.js";
import { ensureLms, familySectionIds, sessionInSections, resolveClass, teaches, TEACHING, LEADERS } from "./lmsClass.js";

const r = Router();

/* ================= schema (idempotent) ================= */
try {
  run(`CREATE TABLE IF NOT EXISTS live_rooms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    host_user_id INTEGER NOT NULL,
    schedule_id INTEGER, classroom_id INTEGER, grade_id INTEGER, subject_id INTEGER,
    status TEXT NOT NULL DEFAULT 'live',
    waiting_room INTEGER DEFAULT 1, locked INTEGER DEFAULT 0, chat_open INTEGER DEFAULT 1,
    presenting INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')), started_at TEXT, ended_at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS live_participants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room_id INTEGER NOT NULL, user_id INTEGER, token TEXT NOT NULL,
    display_name TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'guest',
    status TEXT NOT NULL DEFAULT 'waiting',
    muted INTEGER DEFAULT 0, video_on INTEGER DEFAULT 1, hand INTEGER DEFAULT 0,
    joined_at TEXT DEFAULT (datetime('now')), admitted_at TEXT, left_at TEXT,
    last_seen INTEGER DEFAULT 0)`);
  run(`CREATE INDEX IF NOT EXISTS ix_lp_room ON live_participants(room_id, status)`);
  run(`CREATE TABLE IF NOT EXISTS live_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, room_id INTEGER NOT NULL,
    participant_id INTEGER, author TEXT, role TEXT, kind TEXT DEFAULT 'chat',
    body TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS live_qa (
    id INTEGER PRIMARY KEY AUTOINCREMENT, room_id INTEGER NOT NULL,
    participant_id INTEGER, author TEXT, body TEXT,
    status TEXT DEFAULT 'open', answer TEXT, answered_by TEXT,
    upvoters TEXT DEFAULT '[]', created_at TEXT DEFAULT (datetime('now')), answered_at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS live_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, room_id INTEGER NOT NULL,
    actor TEXT, kind TEXT, payload TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE TABLE IF NOT EXISTS live_polls (
    id INTEGER PRIMARY KEY AUTOINCREMENT, room_id INTEGER NOT NULL,
    question TEXT NOT NULL, options TEXT NOT NULL, anonymous INTEGER DEFAULT 0,
    status TEXT DEFAULT 'active', created_by INTEGER, created_at TEXT DEFAULT (datetime('now')), closed_at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS live_poll_votes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, poll_id INTEGER NOT NULL,
    participant_id INTEGER NOT NULL, option_index INTEGER NOT NULL,
    updated_at TEXT DEFAULT (datetime('now')),
    UNIQUE(poll_id, participant_id))`);
  run(`CREATE TABLE IF NOT EXISTS live_quizzes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, room_id INTEGER NOT NULL, title TEXT NOT NULL,
    status TEXT DEFAULT 'draft', created_by INTEGER, created_by_name TEXT,
    created_at TEXT DEFAULT (datetime('now')), closed_at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS live_quiz_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, quiz_id INTEGER NOT NULL, order_no INTEGER,
    prompt TEXT NOT NULL, options TEXT NOT NULL, answer_index INTEGER, time_sec INTEGER DEFAULT 30)`);
  run(`CREATE TABLE IF NOT EXISTS live_quiz_answers (
    id INTEGER PRIMARY KEY AUTOINCREMENT, quiz_id INTEGER NOT NULL, question_id INTEGER NOT NULL,
    participant_id INTEGER NOT NULL, participant_name TEXT, choice INTEGER,
    correct INTEGER DEFAULT 0, points INTEGER DEFAULT 0, ms INTEGER, answered_at TEXT DEFAULT (datetime('now')))`);
  run(`CREATE INDEX IF NOT EXISTS ix_lqa ON live_quiz_answers(quiz_id, question_id, participant_id)`);
} catch (e) { console.warn("[liveclass] schema boot:", e.message); }

/* ================= live runtime registry =================
   In-memory handles over the DB source of truth. Rooms hydrate lazily;
   a `bun --hot` reload drops handles (clients auto-reconnect + hello
   resync) and any quiz that was mid-flight is honestly closed out. */
const Registry = new Map(); // roomId -> { parts: Map(pid -> conn), speaking: Map, quizState, quizTimer }
const Tickets = new Map();  // ticket -> { pid, roomId, exp, used }
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function newCode() {
  for (let i = 0; i < 6; i++) {
    let s = "";
    for (let j = 0; j < 6; j++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    if (!get("SELECT 1 x FROM live_rooms WHERE code=?", [s])) return s;
  }
  return "ROOM" + Date.now().toString(36).toUpperCase().slice(-4);
}
const roomRow = (code) => get("SELECT * FROM live_rooms WHERE code=?", [String(code || "").toUpperCase()]);
function reg(roomId, hydrate = true) {
  let rt = Registry.get(roomId);
  if (rt) return rt;
  rt = { parts: new Map(), speaking: new Map(), quizState: null, quizTimer: null };
  Registry.set(roomId, rt);
  if (hydrate) {
    // close out a quiz that was active when the process restarted/reloaded
    const q = get("SELECT * FROM live_quizzes WHERE room_id=? AND status='active'", [roomId]);
    if (q) {
      run("UPDATE live_quizzes SET status='closed', closed_at=datetime('now') WHERE id=?", [q.id]);
      run(`INSERT INTO live_messages (room_id,kind,body,author,role) VALUES (?,?,?,?,null)`,
        [roomId, "system", "Quiz interrupted by a service restart — results up to this point are kept.", "System"]);
    }
    const p = get("SELECT * FROM live_polls WHERE room_id=? AND status='active'", [roomId]);
    if (p) {
      run("UPDATE live_polls SET status='closed', closed_at=datetime('now') WHERE id=?", [p.id]);
    }
  }
  return rt;
}

/* ---------- emit helpers ---------- */
function emitTo(roomId, pid, event, data) {
  const rt = Registry.get(roomId); if (!rt) return false;
  const c = rt.parts.get(pid); if (!c || !c.res) return false;
  try { c.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); return true; }
  catch { rt.parts.delete(pid); return false; }
}
function emit(roomId, audience, event, data) {
  const rt = Registry.get(roomId); if (!rt) return;
  for (const [pid, c] of [...rt.parts]) {
    if (!c.res) continue;
    const st = c.partStatus;
    const fit =
      audience === "all" ||
      (audience === "admitted" && st === "admitted") ||
      (audience === "host" && c.isHost) ||
      (audience === "waiting" && st === "waiting");
    if (!fit) continue;
    try { c.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); }
    catch { rt.parts.delete(pid); }
  }
}
function speakingOf(roomId, pid) {
  const rt = Registry.get(roomId);
  return !!(rt && rt.speaking && rt.speaking.get(pid));
}
function partList(room, forHost) {
  const rows = all(`SELECT * FROM live_participants WHERE room_id=? AND status IN ('admitted')
    ORDER BY CASE WHEN role='host' THEN 0 ELSE 1 END, admitted_at`, [room.id]);
  const waiting = forHost ? all(`SELECT * FROM live_participants WHERE room_id=? AND status='waiting' ORDER BY joined_at`, [room.id]) : [];
  return {
    admitted: rows.map(p => ({
      id: p.id, name: p.display_name, role: p.role, muted: !!p.muted, video_on: !!p.video_on,
      hand: !!p.hand, speaking: speakingOf(room.id, p.id), presenting: !!room.presenting && p.role === "host",
    })),
    waiting: waiting.map(p => ({ id: p.id, name: p.display_name, role: p.role, since: p.joined_at })),
  };
}
function broadcastParticipants(room) {
  const rt = Registry.get(room.id); if (!rt) return;
  for (const [pid, c] of [...rt.parts]) {
    if (!c.res) continue;
    const forHost = c.isHost;
    const list = partList(room, forHost);
    if (!forHost) list.waiting = [];
    try { c.res.write(`event: participants\ndata: ${JSON.stringify({ ...list, me: pid })}\n\n`); }
    catch { rt.parts.delete(pid); }
  }
}
function systemMsg(room, text) {
  const id = run("INSERT INTO live_messages (room_id,kind,body,author,role) VALUES (?,?,?,?,null)",
    [room.id, "system", text, "System"]).lastInsertRowid;
  emit(room.id, "all", "chat", { id, kind: "system", body: text, author: "System", created_at: new Date().toISOString() });
  return id;
}
function auditLive(room, actor, kind, payload = {}) {
  try { run("INSERT INTO live_events (room_id,actor,kind,payload) VALUES (?,?,?,?)", [room.id, actor, kind, JSON.stringify(payload)]); } catch { }
}

/* ---------- participant resolution (never trust the client) ---------- */
function resolveParticipant(req, room) {
  const user = userFromRequest(req);
  let p = null;
  if (user) p = get("SELECT * FROM live_participants WHERE room_id=? AND user_id=? AND status IN ('admitted','waiting') ORDER BY id DESC LIMIT 1", [room.id, user.id]);
  if (!p) {
    const t = req.headers["x-live-token"] || req.query.token;
    if (t) p = get("SELECT * FROM live_participants WHERE room_id=? AND token=? AND status IN ('admitted','waiting') ORDER BY id DESC LIMIT 1", [room.id, String(t)]);
  }
  return p || null;
}
function isHost(p, room) { return !!p && p.role === "host" && room.host_user_id === p.user_id; }
/* a connection attached while the participant was waiting must be upgraded on
   admission, or it keeps receiving only the waiting-filtered events */
function upgradeConn(roomId, pid) {
  const rt = Registry.get(roomId);
  const c = rt && rt.parts.get(pid);
  if (c) { c.partStatus = "admitted"; }
}
function hostGuard(req, res, room) {
  const p = resolveParticipant(req, room);
  if (!isHost(p, room)) { res.status(403).json(fail("Host only — this action is reserved for the teacher who created the class", 403)); return null; }
  return p;
}
const clean = (s, max) => String(s ?? "").replace(/[<>]/g, "").trim().slice(0, max);

/* ================= rooms ================= */
r.get("/api/live/rooms", requireAuth(), (req, res) => {
  ensureLms();
  const fam = familySectionIds(req.user);
  const map = (row) => ({
    ...row,
    my_room: row.host_user_id === req.user.id,
    admitted: get("SELECT COUNT(*) c FROM live_participants WHERE room_id=? AND status='admitted'", [row.id]).c,
    waiting: get("SELECT COUNT(*) c FROM live_participants WHERE room_id=? AND status='waiting'", [row.id]).c,
  });
  const active = all(`SELECT r.*, u.name host_name, g.name grade, s.name subject FROM live_rooms r
    LEFT JOIN users u ON u.id=r.host_user_id LEFT JOIN grades g ON g.id=r.grade_id LEFT JOIN subjects s ON s.id=r.subject_id
    WHERE r.status='live' ORDER BY r.created_at DESC LIMIT 30`).filter((x) => sessionInSections(x, fam)).map(map);
  const ended = all(`SELECT r.*, u.name host_name, g.name grade, s.name subject FROM live_rooms r
    LEFT JOIN users u ON u.id=r.host_user_id LEFT JOIN grades g ON g.id=r.grade_id LEFT JOIN subjects s ON s.id=r.subject_id
    WHERE r.status='ended' ORDER BY r.ended_at DESC LIMIT 20`).filter((x) => sessionInSections(x, fam)).map(map);
  res.json(ok({ active, ended }));
});

r.post("/api/live/rooms", requireAuth(TEACHING), (req, res) => {
  ensureLms();
  const b = { ...(req.body || {}) };
  const leader = LEADERS.includes(req.user.role);
  let schedule = null;
  if (b.schedule_id) {
    schedule = get("SELECT * FROM lms_live_classes WHERE id=?", [int(b.schedule_id)]);
    if (!schedule) return res.status(404).json(fail("Scheduled class not found", 404));
    if (!leader && schedule.teacher_id !== req.user.id) return res.status(403).json(fail("Only the teacher this class is scheduled for can take it live.", 403));
    // Go Live is idempotent: re-going-live from the same schedule re-enters the
    // room that is already open (never a second parallel room).
    const existing = get("SELECT * FROM live_rooms WHERE schedule_id=? AND status='live'", [schedule.id]);
    if (existing) return res.json(ok({ id: existing.id, code: existing.code, url: `/live/${existing.code}`, room: existing, existing: true }));
  }
  // title: explicit → schedule's → error
  const cls = b.section_id ? resolveClass(b.section_id, b.subject_id ?? schedule?.subject_id) : null;
  if (cls) { b.grade_id = cls.grade_id; b.classroom_id = b.classroom_id || cls.classroom_id; }
  if (!schedule && !leader && !(cls && teaches(req.user, cls.section_id, b.subject_id))) {
    return res.status(403).json(fail("Choose one of your own classes — you can go live only for the classes and subjects you teach.", 403));
  }
  const title = clean(b.title, 120) || clean(schedule?.title, 120);
  if (title.length < 3) return res.status(400).json(fail("Give the class a title (3+ characters)"));
  const code = newCode();
  const id = run(`INSERT INTO live_rooms (code,title,host_user_id,schedule_id,classroom_id,grade_id,subject_id,status,waiting_room,section_id)
    VALUES (?,?,?,?,?,?,?,'live',?,?)`,
    [code, title, req.user.id, schedule?.id ?? null, b.classroom_id || schedule?.classroom_id || null,
      b.grade_id || schedule?.grade_id || null, b.subject_id || schedule?.subject_id || null,
      b.waiting_room === false ? 0 : 1, cls?.section_id ?? schedule?.section_id ?? null]).lastInsertRowid;
  if (schedule) run("UPDATE lms_live_classes SET status='Live', meeting_url=? WHERE id=?", [`/live/${code}`, schedule.id]);
  audit(req.user, "GO_LIVE", "live_room", id, { code, title });
  const room = get("SELECT * FROM live_rooms WHERE id=?", [id]);
  res.json(ok({ id, code, url: `/live/${code}`, room }));
});

/* pre-join page — public (guests hold only the link); no participant PII */
r.get("/api/live/rooms/:code", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found for this link", 404));
  const host = get("SELECT name FROM users WHERE id=?", [room.host_user_id]);
  res.json(ok({
    room: {
      code: room.code, title: room.title, status: room.status,
      host_name: host?.name || "Teacher", waiting_room: !!room.waiting_room,
      locked: !!room.locked, chat_open: !!room.chat_open, presenting: !!room.presenting,
      grade: get("SELECT name FROM grades WHERE id=?", [room.grade_id || 0])?.name || null,
      subject: get("SELECT name FROM subjects WHERE id=?", [room.subject_id || 0])?.name || null,
      started_at: room.started_at, ended_at: room.ended_at,
      admitted: get("SELECT COUNT(*) c FROM live_participants WHERE room_id=? AND status='admitted'", [room.id]).c,
      waiting: get("SELECT COUNT(*) c FROM live_participants WHERE room_id=? AND status='waiting'", [room.id]).c,
    },
  }));
});

/* ================= join ================= */
r.post("/api/live/rooms/:code/join", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found for this link", 404));
  if (room.status === "ended") return res.status(410).json(fail("This class has already ended", 410));
  const user = userFromRequest(req);
  const b = req.body || {};
  let p = null, reused = false;

  if (user) {
    const prior = get("SELECT * FROM live_participants WHERE room_id=? AND user_id=? ORDER BY id DESC LIMIT 1", [room.id, user.id]);
    if (prior && (prior.status === "waiting" || prior.status === "admitted")) { p = prior; reused = true; }
  }
  if (!p) {
    let name = null, role = "guest", uid = null;
    if (user) {
      uid = user.id;
      name = clean(user.name, 60);
      if (room.host_user_id === user.id) role = "host";
      else if (["Teacher", "HOD", "Principal", "School Admin"].includes(user.role)) role = "teacher";
      else if (user.role === "Student") role = "student";
      else if (user.role === "Parent") role = "parent";
      else role = "staff";
    } else {
      name = clean(b.display_name, 60);
      if (name.length < 2) return res.status(400).json(fail("Enter your name (2+ characters) so the host can identify you"));
    }
    const status = (role === "host" || !room.waiting_room) ? "admitted" : "waiting";
    const token = crypto.randomUUID();
    const id = run(`INSERT INTO live_participants (room_id,user_id,token,display_name,role,status,admitted_at,last_seen)
      VALUES (?,?,?,?,?,?,?,?)`,
      [room.id, uid, token, name, role, status, status === "admitted" ? new Date().toISOString() : null, Date.now()]).lastInsertRowid;
    p = get("SELECT * FROM live_participants WHERE id=?", [id]);
  }

  if (room.locked && !isHost(p, room) && p.status !== "admitted") {
    run("UPDATE live_participants SET status='denied' WHERE id=?", [p.id]);
    return res.status(403).json(fail("The host has locked this class", 403));
  }

  if (isHost(p, room) && !room.started_at) {
    run("UPDATE live_rooms SET started_at=datetime('now') WHERE id=?", [room.id]);
    room.started_at = new Date().toISOString();
  }
  auditLive(room, p.display_name, reused ? "reattach" : "join", { role: p.role, status: p.status });
  if (p.status === "admitted" && !reused) {
    reg(room.id);
    systemMsg(room, `${p.display_name} joined the class`);
    broadcastParticipants(room);
  } else if (p.status === "waiting") {
    broadcastParticipants(room); // host sees the waiting list grow
  }
  res.json(ok({
    participant_id: p.id, token: p.token, status: p.status, role: p.role,
    display_name: p.display_name, reused,
  }));
});

/* ================= SSE ticket + stream ================= */
r.post("/api/live/rooms/:code/ticket", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found for this link", 404));
  const p = resolveParticipant(req, room);
  if (!p) return res.status(401).json(fail("Join the class before opening the live stream", 401));
  const t = crypto.randomBytes(16).toString("hex");
  Tickets.set(t, { pid: p.id, roomId: room.id, exp: Date.now() + 60_000, used: false });
  if (Tickets.size > 600) { // GC oldest expired
    const now = Date.now();
    for (const [k, v] of Tickets) { if (v.exp < now - 60_000) Tickets.delete(k); if (Tickets.size < 400) break; }
  }
  res.json(ok({ ticket: t }));
});

r.get("/api/live/rooms/:code/events", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const t = String(req.query.ticket || "");
  const tk = Tickets.get(t);
  if (!tk || tk.used || tk.exp < Date.now() || tk.roomId !== room.id) {
    return res.status(401).json(fail("Ticket expired — request a new one", 401));
  }
  const p = get("SELECT * FROM live_participants WHERE id=?", [tk.pid]);
  if (!p || p.room_id !== room.id || !["admitted", "waiting"].includes(p.status)) {
    return res.status(401).json(fail("Participant is no longer active", 401));
  }
  Tickets.delete(t);
  reg(room.id);
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
  });
  try { res.write(":stream\n\n"); } catch { return; }

  // hello — full state resync (also serves reconnects; no replay needed).
  // Waiting participants get ONLY their own status — no class content until admitted.
  const forHost = isHost(p, room);
  const isWaiting = p.status === "waiting";
  const myVote = isWaiting ? null : get("SELECT option_index FROM live_poll_votes v JOIN live_polls pl ON pl.id=v.poll_id WHERE pl.room_id=? AND pl.status='active' AND v.participant_id=?", [room.id, p.id]);
  const activePoll = isWaiting ? null : get("SELECT * FROM live_polls WHERE room_id=? AND status='active'", [room.id]);
  const activeQuiz = isWaiting ? null : get("SELECT * FROM live_quizzes WHERE room_id=? AND status='active'", [room.id]);
  const rt = Registry.get(room.id);
  const quizHello = activeQuiz ? {
    id: activeQuiz.id, title: activeQuiz.title,
    state: rt?.quizState || null,
    // exact resync for reconnects mid-flight: the live question (phase question)
    // or the just-revealed results (phase results)
    question: (rt?.quizState?.phase === "question")
      ? (() => { const q = get("SELECT * FROM live_quiz_questions WHERE id=?", [rt.quizState.questionId]);
          return q ? { quiz_id: activeQuiz.id, idx: rt.quizState.idx, total: rt.quizState.total, question_id: q.id, prompt: q.prompt, options: JSON.parse(q.options), time_sec: q.time_sec, ends_at: rt.quizState.endsAt } : null; })()
      : null,
    results: (rt?.quizState?.phase === "results") ? (rt.quizState.lastResults || null) : null,
    final: null,
  } : (() => {
    // no active quiz — resync the LAST finished one so a reconnect/refresh
    // after the final whistle still rebuilds the final-scores view
    const last = get("SELECT * FROM live_quizzes WHERE room_id=? AND status='closed' ORDER BY id DESC LIMIT 1", [room.id]);
    if (!last || isWaiting) return null;
    const board = leaderboard(last.id);
    if (!board.length) return null;
    return { id: last.id, title: last.title, state: null, question: null, results: null, final: { quiz_id: last.id, leaderboard: board, per_participant: board.map(b => ({ name: b.name, points: b.points, correct: b.correct ?? 0, answered: b.answered ?? 0 })) } };
  })();
  const hello = {
    room: {
      code: room.code, title: room.title, status: room.status, waiting_room: !!room.waiting_room,
      locked: !!room.locked, chat_open: !!room.chat_open, presenting: !!room.presenting,
      started_at: room.started_at,
    },
    me: {
      id: p.id, name: p.display_name, role: p.role, status: p.status,
      muted: !!p.muted, video_on: !!p.video_on, hand: !!p.hand, host: forHost,
    },
    participants: isWaiting ? { admitted: [], waiting: [] } : partList(room, forHost),
    messages: isWaiting ? [] : all(`SELECT * FROM live_messages WHERE room_id=? ORDER BY id DESC LIMIT 100`, [room.id]).reverse(),
    qa: isWaiting ? [] : all(`SELECT * FROM live_qa WHERE room_id=? AND status != 'dismissed' ORDER BY id DESC LIMIT 100`, [room.id]).reverse(),
    poll: activePoll ? {
      id: activePoll.id, question: activePoll.question,
      options: JSON.parse(activePoll.options), anonymous: !!activePoll.anonymous,
      my_vote: myVote ? myVote.option_index : null,
    } : null,
    quiz: quizHello,
    ts: Date.now(),
  };
  try { res.write(`event: hello\ndata: ${JSON.stringify(hello)}\n\n`); } catch { return; }

  // attach
  const conn = { res, partStatus: p.status, isHost: forHost, openedAt: Date.now() };
  const stale = rt.parts.get(p.id);
  if (stale && stale.res !== res) { try { stale.res.end(); } catch { } }
  rt.parts.set(p.id, conn);
  run("UPDATE live_participants SET last_seen=? WHERE id=?", [Date.now(), p.id]);

  let waitTimer = null;
  if (p.status === "waiting") {
    waitTimer = setTimeout(() => { // waiting holds are capped (10 min), then re-ask
      try { res.end(); } catch { }
      if (rt.parts.get(p.id)?.res === res) rt.parts.delete(p.id);
    }, 10 * 60_000);
  }
  req.on("close", () => {
    if (waitTimer) clearTimeout(waitTimer);
    rt.speaking.delete(p.id);
    const cur = rt.parts.get(p.id);
    if (cur && cur.res === res) rt.parts.delete(p.id);
  });
});

/* ================= self-service commands ================= */
r.post("/api/live/rooms/:code/leave", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = resolveParticipant(req, room);
  if (!p) return res.status(401).json(fail("Join the class first", 401));
  if (p.status === "admitted") {
    run("UPDATE live_participants SET status='left', left_at=datetime('now') WHERE id=?", [p.id]);
    const rt = Registry.get(room.id);
    if (rt) {
      const c = rt.parts.get(p.id);
      if (c?.res) { try { c.res.end(); } catch { } } // clean end — no zombie streams
      rt.parts.delete(p.id);
      rt.speaking.delete(p.id);
    }
    systemMsg(room, isHost(p, room) ? `${p.display_name} (host) stepped away` : `${p.display_name} left the class`);
    broadcastParticipants(room);
    auditLive(room, p.display_name, "leave", {});
  }
  res.json(ok({}));
});

r.post("/api/live/rooms/:code/state", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = resolveParticipant(req, room);
  if (!p || p.status !== "admitted") return res.status(403).json(fail("You are not in this class yet", 403));
  const b = req.body || {};
  const sets = [], vals = [];
  if (typeof b.muted === "boolean") { sets.push("muted=?"); vals.push(b.muted ? 1 : 0); }
  if (typeof b.video_on === "boolean") { sets.push("video_on=?"); vals.push(b.video_on ? 1 : 0); }
  if (typeof b.hand === "boolean") { sets.push("hand=?"); vals.push(b.hand ? 1 : 0); }
  if (sets.length) { run(`UPDATE live_participants SET ${sets.join(",")} WHERE id=?`, [...vals, p.id]); }
  const rt = Registry.get(room.id);
  if (rt && typeof b.speaking === "boolean") {
    if (b.speaking) rt.speaking.set(p.id, true); else rt.speaking.delete(p.id);
    // ephemeral — a light targeted event, never a full participants broadcast
    emit(room.id, "admitted", "speaking", { pid: p.id, on: !!b.speaking });
  }
  // durable, visible-in-list states get the full refresh; speaking does not
  if (sets.length) broadcastParticipants(room);
  if (b.hand) emit(room.id, "host", "hand_raised", { name: p.display_name, at: new Date().toISOString() });
  res.json(ok({}));
});

r.post("/api/live/rooms/:code/chat", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = resolveParticipant(req, room);
  if (!p || p.status !== "admitted") return res.status(403).json(fail("You are not in this class yet", 403));
  if (!room.chat_open && !isHost(p, room)) return res.status(403).json(fail("Chat is locked by the host", 403));
  const body = clean(req.body?.body, 500);
  if (body.length < 1) return res.status(400).json(fail("Message is empty"));
  const id = run("INSERT INTO live_messages (room_id,participant_id,author,role,kind,body) VALUES (?,?,?,?, 'chat',?)",
    [room.id, p.id, p.display_name, p.role, body]).lastInsertRowid;
  emit(room.id, "admitted", "chat", { id, kind: "chat", author: p.display_name, role: p.role, body, created_at: new Date().toISOString() });
  res.json(ok({ id }));
});

/* ---------- Q&A ---------- */
r.post("/api/live/rooms/:code/qa", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = resolveParticipant(req, room);
  if (!p || p.status !== "admitted") return res.status(403).json(fail("You are not in this class yet", 403));
  const body = clean(req.body?.body, 300);
  if (body.length < 3) return res.status(400).json(fail("Ask a real question (3+ characters)"));
  const id = run("INSERT INTO live_qa (room_id,participant_id,author,body,status) VALUES (?,?,?,?,'open')",
    [room.id, p.id, p.display_name, body]).lastInsertRowid;
  const item = get("SELECT * FROM live_qa WHERE id=?", [id]);
  emit(room.id, "admitted", "qa", { item });
  emit(room.id, "host", "qa_new", { item });
  res.json(ok({ id }));
});
r.post("/api/live/rooms/:code/qa/:id/upvote", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = resolveParticipant(req, room);
  if (!p || p.status !== "admitted") return res.status(403).json(fail("You are not in this class yet", 403));
  const item = get("SELECT * FROM live_qa WHERE id=? AND room_id=?", [int(req.params.id), room.id]);
  if (!item || item.status !== "open") return res.status(400).json(fail("That question is no longer open"));
  let ups = JSON.parse(item.upvoters || "[]");
  if (ups.includes(p.id)) ups = ups.filter(x => x !== p.id); else ups.push(p.id);
  run("UPDATE live_qa SET upvoters=? WHERE id=?", [JSON.stringify(ups), item.id]);
  const updated = get("SELECT * FROM live_qa WHERE id=?", [item.id]);
  emit(room.id, "admitted", "qa_update", { item: updated });
  res.json(ok({ upvotes: ups.length }));
});
r.post("/api/live/rooms/:code/qa/:id/answer", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = hostGuard(req, res, room); if (!p) return;
  const item = get("SELECT * FROM live_qa WHERE id=? AND room_id=?", [int(req.params.id), room.id]);
  if (!item) return res.status(404).json(fail("Question not found", 404));
  const body = clean(req.body?.body, 500);
  if (body.length < 1) return res.status(400).json(fail("Answer text is required"));
  run("UPDATE live_qa SET status='answered', answer=?, answered_by=?, answered_at=datetime('now') WHERE id=?", [body, p.display_name, item.id]);
  const updated = get("SELECT * FROM live_qa WHERE id=?", [item.id]);
  emit(room.id, "admitted", "qa_update", { item: updated });
  auditLive(room, p.display_name, "qa_answer", { id: item.id });
  res.json(ok({}));
});
r.post("/api/live/rooms/:code/qa/:id/dismiss", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = hostGuard(req, res, room); if (!p) return;
  const item = get("SELECT * FROM live_qa WHERE id=? AND room_id=?", [int(req.params.id), room.id]);
  if (!item) return res.status(404).json(fail("Question not found", 404));
  run("UPDATE live_qa SET status='dismissed' WHERE id=?", [item.id]);
  emit(room.id, "admitted", "qa_update", { item: get("SELECT * FROM live_qa WHERE id=?", [item.id]) });
  res.json(ok({}));
});

/* ---------- polls ---------- */
r.post("/api/live/rooms/:code/polls", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = hostGuard(req, res, room); if (!p) return;
  if (get("SELECT 1 x FROM live_polls WHERE room_id=? AND status='active'", [room.id])) {
    return res.status(400).json(fail("A poll is already running — close it first"));
  }
  const question = clean(req.body?.question, 200);
  const options = (Array.isArray(req.body?.options) ? req.body.options : []).map(o => clean(o, 80)).filter(o => o.length > 0);
  if (question.length < 3) return res.status(400).json(fail("Poll question is too short"));
  if (options.length < 2 || options.length > 6) return res.status(400).json(fail("A poll needs 2–6 options"));
  const anonymous = !!req.body?.anonymous;
  const id = run("INSERT INTO live_polls (room_id,question,options,anonymous,status,created_by) VALUES (?,?,?,?,'active',?)",
    [room.id, question, JSON.stringify(options), anonymous ? 1 : 0, p.user_id]).lastInsertRowid;
  const poll = { id, question, options, anonymous };
  emit(room.id, "admitted", "poll", { poll });
  systemMsg(room, "The host started a poll");
  auditLive(room, p.display_name, "poll_create", { id });
  res.json(ok({ id }));
});
function pollTally(pollId) {
  const counts = {};
  const votes = all("SELECT * FROM live_poll_votes WHERE poll_id=? ORDER BY id", [pollId]);
  for (const v of votes) counts[v.option_index] = (counts[v.option_index] || 0) + 1;
  return { counts, total: votes.length, votes };
}
r.post("/api/live/rooms/:code/polls/:id/vote", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = resolveParticipant(req, room);
  if (!p || p.status !== "admitted") return res.status(403).json(fail("You are not in this class yet", 403));
  const poll = get("SELECT * FROM live_polls WHERE id=? AND room_id=? AND status='active'", [int(req.params.id), room.id]);
  if (!poll) return res.status(400).json(fail("That poll is not open"));
  const idx = int(req.body?.option_index, -1);
  const nOptions = JSON.parse(poll.options).length;
  if (idx < 0 || idx >= nOptions) return res.status(400).json(fail("Pick one of the options"));
  run(`INSERT INTO live_poll_votes (poll_id,participant_id,option_index) VALUES (?,?,?)
    ON CONFLICT(poll_id, participant_id) DO UPDATE SET option_index=excluded.option_index, updated_at=datetime('now')`,
    [poll.id, p.id, idx]);
  const { counts, total } = pollTally(poll.id);
  emitTo(room.id, p.id, "me", { voted: { poll_id: poll.id, option_index: idx } });
  emit(room.id, "host", "poll_live", { poll_id: poll.id, counts, total });
  res.json(ok({ locked: idx }));
});
r.post("/api/live/rooms/:code/polls/:id/close", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = hostGuard(req, res, room); if (!p) return;
  const poll = get("SELECT * FROM live_polls WHERE id=? AND room_id=? AND status='active'", [int(req.params.id), room.id]);
  if (!poll) return res.status(400).json(fail("No active poll with that id"));
  run("UPDATE live_polls SET status='closed', closed_at=datetime('now') WHERE id=?", [poll.id]);
  const { counts, total, votes } = pollTally(poll.id);
  const roster = poll.anonymous ? null : votes.map(v => ({
    name: (get("SELECT display_name FROM live_participants WHERE id=?", [v.participant_id]) || {}).display_name || "—",
    option_index: v.option_index,
  }));
  emit(room.id, "admitted", "poll_results", {
    poll: { id: poll.id, question: poll.question, options: JSON.parse(poll.options), anonymous: !!poll.anonymous },
    counts, total, roster,
  });
  auditLive(room, p.display_name, "poll_close", { id: poll.id, total });
  res.json(ok({ total }));
});

/* ---------- quizzes (server-timed state machine) ---------- */
r.post("/api/live/rooms/:code/quizzes", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = hostGuard(req, res, room); if (!p) return;
  const title = clean(req.body?.title, 120);
  const questions = Array.isArray(req.body?.questions) ? req.body.questions : [];
  if (title.length < 3) return res.status(400).json(fail("Give the quiz a title"));
  if (!questions.length || questions.length > 30) return res.status(400).json(fail("A quiz has 1–30 questions"));
  for (const q of questions) {
    if (clean(q?.prompt, 300).length < 3) return res.status(400).json(fail("Every question needs a prompt"));
    const opts = (Array.isArray(q?.options) ? q.options : []).map(o => clean(o, 100)).filter(o => o.length > 0);
    if (opts.length !== 4) return res.status(400).json(fail("Every question needs exactly 4 options"));
    if (!(Number.isInteger(q?.answer_index) && q.answer_index >= 0 && q.answer_index < 4)) return res.status(400).json(fail("Mark the correct option for every question"));
    if (!(Number.isInteger(q?.time_sec) && q.time_sec >= 10 && q.time_sec <= 120)) return res.status(400).json(fail("Per-question time must be 10–120 seconds"));
  }
  const id = run("INSERT INTO live_quizzes (room_id,title,status,created_by,created_by_name) VALUES (?,?,'draft',?,?)",
    [room.id, title, p.user_id, p.display_name]).lastInsertRowid;
  questions.forEach((q, i) => {
    run("INSERT INTO live_quiz_questions (quiz_id,order_no,prompt,options,answer_index,time_sec) VALUES (?,?,?,?,?,?)",
      [id, i, clean(q.prompt, 300), JSON.stringify(q.options.map(o => clean(o, 100))), q.answer_index, q.time_sec]);
  });
  res.json(ok({ id, count: questions.length }));
});
function startQuestion(roomId, quizId, idx) {
  const room = get("SELECT * FROM live_rooms WHERE id=?", [roomId]);
  const qs = all("SELECT * FROM live_quiz_questions WHERE quiz_id=? ORDER BY order_no", [quizId]);
  if (!room || !qs[idx]) return finishQuiz(roomId, quizId);
  const q = qs[idx];
  const endsAt = Date.now() + q.time_sec * 1000;
  const rt = reg(roomId);
  rt.quizState = { quizId, idx, phase: "question", endsAt, total: qs.length, questionId: q.id, startedAt: Date.now(), time_sec: q.time_sec };
  emit(roomId, "admitted", "quiz_question", {
    quiz_id: quizId, idx, total: qs.length, question_id: q.id,
    prompt: q.prompt, options: JSON.parse(q.options), time_sec: q.time_sec, ends_at: endsAt,
  });
  clearTimeout(rt.quizTimer || undefined);
  rt.quizTimer = setTimeout(() => endQuestion(roomId, quizId, idx), q.time_sec * 1000 + 350);
}
function endQuestion(roomId, quizId, idx) {
  const rt = reg(roomId);
  const st = rt.quizState;
  const q = get("SELECT * FROM live_quiz_questions WHERE quiz_id=? AND order_no=?", [quizId, idx]);
  if (!q || !st || st.quizId !== quizId || st.phase !== "question") return;
  st.phase = "results";
  const answers = all("SELECT * FROM live_quiz_answers WHERE question_id=? ORDER BY id", [q.id]);
  const counts = {};
  for (const a of answers) counts[a.choice] = (counts[a.choice] || 0) + 1;
  const board = leaderboard(quizId);
  const resultsPayload = {
    quiz_id: quizId, idx, question_id: q.id, counts, correct_index: q.answer_index,
    answered: answers.length, leaderboard: board.slice(0, 10), next_in: 4500,
  };
  st.lastResults = resultsPayload;
  emit(roomId, "admitted", "quiz_results", resultsPayload);
  clearTimeout(rt.quizTimer || undefined);
  rt.quizTimer = setTimeout(() => {
    const total = get("SELECT COUNT(*) c FROM live_quiz_questions WHERE quiz_id=?", [quizId]).c;
    if (idx + 1 < total) startQuestion(roomId, quizId, idx + 1); else finishQuiz(roomId, quizId);
  }, 4500);
}
function leaderboard(quizId) {
  const rows = all(`SELECT participant_id, participant_name, SUM(points) pts, SUM(correct) crct, COUNT(*) n
    FROM live_quiz_answers WHERE quiz_id=? GROUP BY participant_id ORDER BY pts DESC`, [quizId]);
  return rows.map((x, i) => ({ rank: i + 1, name: x.participant_name || "—", points: x.pts, correct: x.crct, answered: x.n }));
}
function finishQuiz(roomId, quizId) {
  const rt = reg(roomId);
  clearTimeout(rt.quizTimer || undefined);
  rt.quizState = null; rt.quizTimer = null;
  run("UPDATE live_quizzes SET status='closed', closed_at=datetime('now') WHERE id=?", [quizId]);
  const board = leaderboard(quizId);
  const per = board.map(b => ({ name: b.name, points: b.points, correct: b.correct, answered: b.answered }));
  emit(roomId, "admitted", "quiz_final", { quiz_id: quizId, leaderboard: board, per_participant: per });
  const room = get("SELECT * FROM live_rooms WHERE id=?", [roomId]);
  if (room) systemMsg(room, "Quiz finished — results are in the Quiz panel");
}
r.post("/api/live/rooms/:code/quizzes/:id/launch", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = hostGuard(req, res, room); if (!p) return;
  const quiz = get("SELECT * FROM live_quizzes WHERE id=? AND room_id=?", [int(req.params.id), room.id]);
  if (!quiz) return res.status(404).json(fail("Quiz not found", 404));
  if (quiz.status === "active") return res.status(400).json(fail("That quiz is already running"));
  const open = get("SELECT 1 x FROM live_quizzes WHERE room_id=? AND status='active'", [room.id]);
  if (open) return res.status(400).json(fail("A quiz is already running — close it first"));
  const count = get("SELECT COUNT(*) c FROM live_quiz_questions WHERE quiz_id=?", [quiz.id]).c;
  if (!count) return res.status(400).json(fail("This quiz has no questions"));
  run("UPDATE live_quizzes SET status='active' WHERE id=?", [quiz.id]);
  emit(room.id, "admitted", "quiz", { quiz: { id: quiz.id, title: quiz.title, total: count } });
  auditLive(room, p.display_name, "quiz_launch", { id: quiz.id });
  setTimeout(() => startQuestion(room.id, quiz.id, 0), 400);
  res.json(ok({}));
});
r.post("/api/live/rooms/:code/quizzes/:id/answer", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = resolveParticipant(req, room);
  if (!p || p.status !== "admitted") return res.status(403).json(fail("You are not in this class yet", 403));
  const rt = Registry.get(room.id);
  const st = rt && rt.quizState;
  if (!st || st.quizId !== int(req.params.id) || st.phase !== "question") return res.status(400).json(fail("No question is open right now"));
  const qid = int(req.body?.question_id, 0);
  if (qid !== st.questionId) return res.status(400).json(fail("That question is not the one on screen"));
  if (Date.now() > st.endsAt + 400) return res.status(400).json(fail("Time is up for this question"));
  if (get("SELECT 1 x FROM live_quiz_answers WHERE question_id=? AND participant_id=?", [qid, p.id])) {
    return res.status(400).json(fail("You already answered this question"));
  }
  const q = get("SELECT * FROM live_quiz_questions WHERE id=?", [qid]);
  const choice = int(req.body?.choice, -1);
  if (choice < 0 || choice > 3) return res.status(400).json(fail("Pick option 1–4"));
  const ms = Date.now() - st.startedAt;
  const correct = choice === q.answer_index ? 1 : 0;
  const points = correct ? 100 + Math.max(0, Math.min(50, Math.round(50 * (1 - ms / (st.time_sec * 1000))))) : 0;
  run("INSERT INTO live_quiz_answers (quiz_id,question_id,participant_id,participant_name,choice,correct,points,ms) VALUES (?,?,?,?,?,?,?,?)",
    [st.quizId, qid, p.id, p.display_name, choice, correct, points, ms]);
  res.json(ok({ locked: true })); // never echo correctness before the reveal
});
r.post("/api/live/rooms/:code/quizzes/:id/close", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = hostGuard(req, res, room); if (!p) return;
  const quiz = get("SELECT * FROM live_quizzes WHERE id=? AND room_id=? AND status='active'", [int(req.params.id), room.id]);
  if (!quiz) return res.status(400).json(fail("No running quiz"));
  const rt = Registry.get(room.id);
  const st = rt?.quizState;
  if (st && st.phase === "question") { endQuestion(room.id, quiz.id, st.idx); setTimeout(() => finishQuiz(room.id, quiz.id), 4600); }
  else finishQuiz(room.id, quiz.id);
  auditLive(room, p.display_name, "quiz_close", { id: quiz.id });
  res.json(ok({}));
});

/* ---------- WebRTC signaling relay ---------- */
r.post("/api/live/rooms/:code/signal", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = resolveParticipant(req, room);
  if (!p || p.status !== "admitted") return res.status(403).json(fail("Peers connect only after admission", 403));
  const to = int(req.body?.to, 0);
  const target = get("SELECT * FROM live_participants WHERE id=? AND room_id=? AND status='admitted'", [to, room.id]);
  if (!target) return res.status(400).json(fail("That participant is not active"));
  const kind = String(req.body?.kind || "");
  if (!["offer", "answer", "ice"].includes(kind)) return res.status(400).json(fail("Unknown signal kind"));
  const data = req.body?.data;
  const blob = JSON.stringify(data);
  if (!data || blob.length > 64 * 1024) return res.status(400).json(fail("Bad signal payload"));
  emitTo(room.id, target.id, "signal", { from: p.id, kind, data });
  res.json(ok({}));
});

/* ---------- presentation sync (media itself is client-side) ---------- */
r.post("/api/live/rooms/:code/screen", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = hostGuard(req, res, room); if (!p) return;
  const on = !!req.body?.on;
  run("UPDATE live_rooms SET presenting=? WHERE id=?", [on ? 1 : 0, room.id]);
  room.presenting = on ? 1 : 0;
  emit(room.id, "admitted", "presentation", { on, by: p.display_name });
  systemMsg(room, on ? `${p.display_name} started presenting` : `${p.display_name} stopped presenting`);
  auditLive(room, p.display_name, on ? "present_start" : "present_stop", {});
  res.json(ok({}));
});

/* ================= host-only room powers ================= */
r.post("/api/live/rooms/:code/admit", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = hostGuard(req, res, room); if (!p) return;
  const target = get("SELECT * FROM live_participants WHERE id=? AND room_id=? AND status='waiting'", [int(req.body?.participant_id), room.id]);
  if (!target) return res.status(400).json(fail("No one is waiting with that id"));
  run("UPDATE live_participants SET status='admitted', admitted_at=datetime('now') WHERE id=?", [target.id]);
  upgradeConn(room.id, target.id);
  emitTo(room.id, target.id, "me", { status: "admitted" });
  systemMsg(room, `${target.display_name} joined the class`);
  broadcastParticipants(room);
  auditLive(room, p.display_name, "admit", { who: target.display_name });
  res.json(ok({}));
});
r.post("/api/live/rooms/:code/admit-all", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = hostGuard(req, res, room); if (!p) return;
  const waiting = all("SELECT * FROM live_participants WHERE room_id=? AND status='waiting'", [room.id]);
  for (const t of waiting) {
    run("UPDATE live_participants SET status='admitted', admitted_at=datetime('now') WHERE id=?", [t.id]);
    upgradeConn(room.id, t.id);
    emitTo(room.id, t.id, "me", { status: "admitted" });
  }
  if (waiting.length) { systemMsg(room, `The host admitted all ${waiting.length} waiting`); broadcastParticipants(room); }
  auditLive(room, p.display_name, "admit_all", { n: waiting.length });
  res.json(ok({ admitted: waiting.length }));
});
r.post("/api/live/rooms/:code/deny", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = hostGuard(req, res, room); if (!p) return;
  const target = get("SELECT * FROM live_participants WHERE id=? AND room_id=? AND status='waiting'", [int(req.body?.participant_id), room.id]);
  if (!target) return res.status(400).json(fail("No one is waiting with that id"));
  run("UPDATE live_participants SET status='denied' WHERE id=?", [target.id]);
  emitTo(room.id, target.id, "me", { status: "denied" });
  const rt = Registry.get(room.id);
  if (rt) {
    const c = rt.parts.get(target.id);
    if (c?.res) { try { c.res.end(); } catch { } }
    rt.parts.delete(target.id);
  }
  auditLive(room, p.display_name, "deny", { who: target.display_name });
  broadcastParticipants(room);
  res.json(ok({}));
});
r.post("/api/live/rooms/:code/remove", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = hostGuard(req, res, room); if (!p) return;
  const target = get("SELECT * FROM live_participants WHERE id=? AND room_id=? AND status='admitted'", [int(req.body?.participant_id), room.id]);
  if (!target || target.id === p.id) return res.status(400).json(fail("Pick a participant to remove"));
  run("UPDATE live_participants SET status='removed', left_at=datetime('now') WHERE id=?", [target.id]);
  emitTo(room.id, target.id, "me", { status: "removed" });
  const rt = Registry.get(room.id);
  if (rt) {
    const c = rt.parts.get(target.id);
    if (c?.res) { try { c.res.end(); } catch { } }
    rt.parts.delete(target.id);
    rt.speaking.delete(target.id);
  }
  systemMsg(room, `The host removed ${target.display_name}`);
  broadcastParticipants(room);
  auditLive(room, p.display_name, "remove", { who: target.display_name });
  res.json(ok({}));
});
r.post("/api/live/rooms/:code/mute", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = hostGuard(req, res, room); if (!p) return;
  let targets = [];
  if (req.body?.all) targets = all("SELECT * FROM live_participants WHERE room_id=? AND status='admitted' AND role != 'host'", [room.id]);
  else {
    const t = get("SELECT * FROM live_participants WHERE id=? AND room_id=? AND status='admitted'", [int(req.body?.participant_id), room.id]);
    if (t) targets = [t];
  }
  for (const t of targets) {
    run("UPDATE live_participants SET muted=1 WHERE id=?", [t.id]);
    emitTo(room.id, t.id, "me", { force_muted: true });
  }
  if (targets.length) broadcastParticipants(room);
  auditLive(room, p.display_name, req.body?.all ? "mute_all" : "mute", { n: targets.length });
  res.json(ok({ muted: targets.length }));
});
r.post("/api/live/rooms/:code/lock", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = hostGuard(req, res, room); if (!p) return;
  const locked = !!req.body?.locked;
  run("UPDATE live_rooms SET locked=? WHERE id=?", [locked ? 1 : 0, room.id]);
  room.locked = locked ? 1 : 0;
  emit(room.id, "admitted", "room", { locked });
  systemMsg(room, locked ? "The host locked the class — no new joins" : "The host unlocked the class");
  auditLive(room, p.display_name, locked ? "lock" : "unlock", {});
  res.json(ok({ locked }));
});
r.post("/api/live/rooms/:code/chat-lock", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  const p = hostGuard(req, res, room); if (!p) return;
  const open = !!req.body?.open;
  run("UPDATE live_rooms SET chat_open=? WHERE id=?", [open ? 1 : 0, room.id]);
  room.chat_open = open ? 1 : 0;
  emit(room.id, "admitted", "room", { chat_open: open });
  systemMsg(room, open ? "The host opened chat for everyone" : "The host locked chat — only the host can type");
  auditLive(room, p.display_name, open ? "chat_unlock" : "chat_lock", {});
  res.json(ok({ chat_open: open }));
});
r.post("/api/live/rooms/:code/end", (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  // End may also come from the LMS panel before the host ever opened the room:
  // the room CREATOR (verified Bearer user id == host_user_id) can always end.
  // Every other power still requires the host to be in the room.
  const user = userFromRequest(req);
  const p = resolveParticipant(req, room);
  const creator = user && room.host_user_id === user.id;
  if (!isHost(p, room) && !creator) {
    return res.status(403).json(fail("Host only — this action is reserved for the teacher who created the class", 403));
  }
  if (room.status === "ended") return res.json(ok({}));
  run("UPDATE live_rooms SET status='ended', ended_at=datetime('now') WHERE id=?", [room.id]);
  if (room.schedule_id) run("UPDATE lms_live_classes SET status='Completed' WHERE id=?", [room.schedule_id]);
  const rt = Registry.get(room.id);
  if (rt) {
    clearTimeout(rt.quizTimer || undefined);
    rt.quizState = null;
    emit(room.id, "all", "room", { status: "ended" });
    for (const [pid, c] of [...rt.parts]) { try { c.res.end(); } catch { } rt.parts.delete(pid); }
  }
  audit(req.user || { id: p?.user_id ?? null }, "END_LIVE_CLASS", "live_room", room.id, { code: room.code });
  auditLive(room, p?.display_name || user?.name || "Host", "end", {});
  res.json(ok({}));
});

/* ================= session report ================= */
r.get("/api/live/rooms/:code/report", requireAuth(["School Admin", "Principal", "HOD", "Teacher"]), (req, res) => {
  const room = roomRow(req.params.code);
  if (!room) return res.status(404).json(fail("No class found", 404));
  if (room.host_user_id !== req.user.id && !["School Admin", "Principal"].includes(req.user.role)) {
    return res.status(403).json(fail("Only the host can open this report", 403));
  }
  const parts = all(`SELECT * FROM live_participants WHERE room_id=? AND status IN ('admitted','left','removed') ORDER BY admitted_at`, [room.id]);
  const host = get("SELECT name FROM users WHERE id=?", [room.host_user_id]);
  const polls = all("SELECT * FROM live_polls WHERE room_id=? ORDER BY id", [room.id]).map(pl => {
    const { counts, total, votes } = pollTally(pl.id);
    return {
      question: pl.question, options: JSON.parse(pl.options), status: pl.status, total,
      counts, roster: pl.anonymous ? null : votes.map(v => ({
        name: (get("SELECT display_name FROM live_participants WHERE id=?", [v.participant_id]) || {}).display_name || "—",
        option_index: v.option_index,
      })),
    };
  });
  const quizzes = all("SELECT * FROM live_quizzes WHERE room_id=? ORDER BY id", [room.id]).map(qz => {
    const qs = all("SELECT * FROM live_quiz_questions WHERE quiz_id=? ORDER BY order_no", [qz.id]);
    return {
      title: qz.title, status: qz.status, questions: qs.length,
      leaderboard: qz.status === "closed" ? leaderboard(qz.id) : [],
    };
  });
  const dur = room.started_at ? Math.max(1, Math.round((new Date(room.ended_at || new Date().toISOString()) - new Date(room.started_at)) / 60000)) : 0;
  res.json(ok({
    room: {
      code: room.code, title: room.title, host_name: host?.name || "—", grade: get("SELECT name FROM grades WHERE id=?", [room.grade_id || 0])?.name || null,
      subject: get("SELECT name FROM subjects WHERE id=?", [room.subject_id || 0])?.name || null,
      started_at: room.started_at, ended_at: room.ended_at, duration_min: dur, status: room.status,
    },
    participants: parts.map(x => ({
      name: x.display_name, role: x.role, status: x.status, joined: x.joined_at, admitted: x.admitted_at, left: x.left_at,
    })),
    stats: {
      chat: get("SELECT COUNT(*) c FROM live_messages WHERE room_id=? AND kind='chat'", [room.id]).c,
      qa: get("SELECT COUNT(*) c FROM live_qa WHERE room_id=?", [room.id]).c,
      events: get("SELECT COUNT(*) c FROM live_events WHERE room_id=?", [room.id]).c,
    },
    polls, quizzes,
    qa: all("SELECT * FROM live_qa WHERE room_id=? ORDER BY id", [room.id]),
  }));
});

/* ================= heartbeat + presence sweep (8s) =================
   Named `ping` events keep the stream observably alive so clients can detect
   a silently dead connection (proxies/half-open sockets) and self-heal. */
if (!globalThis.__liveSweep) {
  globalThis.__liveSweep = setInterval(() => {
    const now = Date.now();
    // liveness ping (named event, so clients can detect a silently dead stream
    // and force a reconnect; the comment line alone is invisible to JS)
    for (const [roomId, rt] of Registry) {
      for (const [pid, c] of [...rt.parts]) {
        if (!c.res) { rt.parts.delete(pid); continue; }
        try {
          c.res.write(":ping\n\n");
          c.res.write(`event: ping\ndata: {"t":${now}}\n\n`);
          run("UPDATE live_participants SET last_seen=? WHERE id=?", [now, pid]);
        }
        catch { rt.parts.delete(pid); rt.speaking.delete(pid); }
      }
    }
    // mark stale admitted participants as left (45s grace for reconnects)
    for (const room of all("SELECT * FROM live_rooms WHERE status='live'")) {
      const rt = Registry.get(room.id); if (!rt) continue;
      const rows = all("SELECT * FROM live_participants WHERE room_id=? AND status='admitted'", [room.id]);
      for (const p of rows) {
        if (rt.parts.has(p.id)) continue;
        if (now - (p.last_seen || 0) > 45_000) {
          run("UPDATE live_participants SET status='left', left_at=datetime('now') WHERE id=?", [p.id]);
          rt.speaking.delete(p.id);
          systemMsg(room, p.role === "host" ? "The host lost connection" : `${p.display_name} left the class`);
          broadcastParticipants(room);
        }
      }
    }
    // ticket GC
    for (const [k, v] of Tickets) if (v.exp < now - 60_000) Tickets.delete(k);
  }, 8_000);
}

export default r;
