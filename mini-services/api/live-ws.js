// Live Digital Classrooms — realtime layer (Bun.serve, :3002).
// One WebSocket endpoint: /api/live-ws. Handles the meeting lifecycle:
// lobby → admit/deny, host full control (mute/unmute anyone, remove, mute-all,
// end), chat + Q&A questions, polls, timed quizzes, and WebRTC signaling relay
// for audio/video/screen-share mesh. Host authority is enforced HERE, on the
// server — a client that is not the room host simply cannot emit host actions.
import { get, run, all } from "./lib/db.js";

const PORT = 3002;
const LOBBY_CAP = 24;          // safety cap for the waiting room
const SWEEP_MS = 15_000;
const IDLE_MS = 60_000;        // dropped links: no hb for 60s → reaped

const CONNS = new Set();       // every live socket: ws.data = { pid, roomId, role, name, title, state, lastSeen, admitted }
let booted = false;

const send = (ws, obj) => { try { ws.send(JSON.stringify(obj)); } catch { /* closing */ } };
const inRoom = (roomId, admittedOnly = true) =>
  [...CONNS].filter(c => c.data && c.data.roomId === roomId && (!admittedOnly || c.data.admitted));
const hostOf = (roomId) => [...CONNS].find(c => c.data && c.data.roomId === roomId && c.data.role === "host");
const lobbyList = (roomId) => inRoom(roomId, false)
  .filter(c => !c.data.admitted)
  .map(c => ({ pid: c.data.pid, name: c.data.name, title: c.data.title, joinedAt: c.data.joinedAt }));
const roster = (roomId) => inRoom(roomId).map(c => ({
  pid: c.data.pid, name: c.data.name, title: c.data.title, role: c.data.role, state: c.data.state,
}));
const pushLobby = (roomId) => { const h = hostOf(roomId); if (h) send(h, { t: "lobby", waiting: lobbyList(roomId) }); };
const broadcast = (roomId, obj, exceptPid = null, admittedOnly = true) => {
  for (const c of inRoom(roomId, admittedOnly)) if (c.data.pid !== exceptPid) send(c, obj);
};

function bearerUser(bearer) {
  if (!bearer) return null;
  try {
    return get(`SELECT u.id, u.name, u.role FROM auth_tokens t JOIN users u ON u.id=t.user_id
      WHERE t.token=? AND t.expires_at > datetime('now')`, [String(bearer)]) || null;
  } catch { return null; }
}

// ---------- quiz auto-close timers ----------
const quizTimers = new Map(); // quizId → Timeout
function closeQuiz(roomId, quizId) {
  const q = get("SELECT * FROM live_quizzes WHERE id=?", [quizId]);
  if (!q || q.status !== "open") return;
  const answers = all("SELECT respondent, choice, correct, answered_ms FROM live_quiz_answers WHERE quiz_id=? ORDER BY id", [quizId]);
  const results = { correct: q.answer_idx, answers };
  run("UPDATE live_quizzes SET status='closed', closed_at=datetime('now'), results=? WHERE id=?", [JSON.stringify(results), quizId]);
  broadcast(roomId, { t: "quiz-results", quiz: { id: quizId, ...results } });
}
function armQuiz(roomId, quizId, seconds) {
  if (quizTimers.has(quizId)) clearTimeout(quizTimers.get(quizId));
  quizTimers.set(quizId, setTimeout(() => { quizTimers.delete(quizId); closeQuiz(roomId, quizId); }, (seconds + 3) * 1000));
}

// ---------- message handling ----------
function handleMessage(ws, m) {
  if (m.t === "hb") { ws.data.lastSeen = Date.now(); return; }
  const d = ws.data;
  if (!d || !d.roomId) return;
  const isHost = d.role === "host";

  switch (m.t) {
    case "state": {
      d.state = { mic: !!m.state?.mic, cam: !!m.state?.cam, hand: !!m.state?.hand, sharing: !!m.state?.sharing };
      broadcast(d.roomId, { t: "peer-state", pid: d.pid, state: d.state }, d.pid);
      break;
    }
    case "signal": {
      const to = inRoom(d.roomId).find(c => c.data.pid === m.to);
      if (to) send(to, { t: "signal", from: d.pid, data: m.data });
      break;
    }
    case "chat": {
      if (!d.admitted) return;
      const text = String(m.text || "").slice(0, 600).trim();
      if (!text) return;
      const kind = m.question ? "question" : "chat";
      const row = run("INSERT INTO live_chat (room_id,from_host,sender,role,title,kind,text) VALUES (?,?,?,?,?,?,?)",
        [d.roomId, isHost ? 1 : 0, d.name, d.role, d.title || null, kind, text]).lastInsertRowid;
      broadcast(d.roomId, { t: "chat", msg: { id: row, fromHost: isHost ? 1 : 0, sender: d.name, role: d.role, title: d.title, kind, text, at: new Date().toISOString() } });
      break;
    }
    case "vote": {
      if (!d.admitted) return;
      const poll = get("SELECT * FROM live_polls WHERE id=? AND room_id=?", [int0(m.pollId), d.roomId]);
      if (!poll || poll.status !== "open") return;
      const dup = get("SELECT 1 FROM live_poll_votes WHERE poll_id=? AND participant_id=?", [poll.id, d.pid]);
      if (dup) return;
      run("INSERT INTO live_poll_votes (poll_id,participant_id,voter,choice) VALUES (?,?,?,?)",
        [poll.id, d.pid, d.name, int0(m.choice)]);
      const votes = all("SELECT choice, COUNT(*) c FROM live_poll_votes WHERE poll_id=? GROUP BY choice", [poll.id]);
      const counts = JSON.parse(poll.options || "[]").map((_, i) => votes.find(v => v.choice === i)?.c || 0);
      const total = counts.reduce((a, b) => a + b, 0);
      if (isHost) send(ws, { t: "poll-tally", pollId: poll.id, counts, total });   // live host view
      else { const h = hostOf(d.roomId); if (h) send(h, { t: "poll-tally", pollId: poll.id, counts, total }); }
      break;
    }
    case "quiz-answer": {
      if (!d.admitted) return;
      const quiz = get("SELECT * FROM live_quizzes WHERE id=? AND room_id=?", [int0(m.quizId), d.roomId]);
      if (!quiz || quiz.status !== "open") return;
      const dup = get("SELECT 1 FROM live_quiz_answers WHERE quiz_id=? AND participant_id=?", [quiz.id, d.pid]);
      if (dup) return;
      const correct = int0(m.choice) === quiz.answer_idx ? 1 : 0;
      run("INSERT INTO live_quiz_answers (quiz_id,participant_id,respondent,choice,correct,answered_ms) VALUES (?,?,?,?,?,?)",
        [quiz.id, d.pid, d.name, int0(m.choice), correct, int0(m.ms)]);
      const h = hostOf(d.roomId);
      if (h) send(h, { t: "quiz-tally", quizId: quiz.id, answered: all("SELECT COUNT(*) c FROM live_quiz_answers WHERE quiz_id=?", [quiz.id])[0].c });
      break;
    }

    // ---------- host-only controls (server-enforced) ----------
    case "admit": {
      if (!isHost) return;
      const target = inRoom(d.roomId, false).find(c => c.data.pid === m.pid && !c.data.admitted);
      if (!target) return;
      target.data.admitted = true;
      run("UPDATE live_participants SET status='admitted', admitted_at=datetime('now') WHERE id=?", [target.data.pid]);
      send(target, { t: "admitted", peers: roster(d.roomId).filter(p => p.pid !== target.data.pid) });
      broadcast(d.roomId, { t: "peer-joined", peer: { pid: target.data.pid, name: target.data.name, title: target.data.title, role: target.data.role, state: target.data.state } }, target.data.pid);
      pushLobby(d.roomId);
      break;
    }
    case "admit-all": {
      if (!isHost) return;
      for (const target of inRoom(d.roomId, false).filter(c => !c.data.admitted).slice(0, LOBBY_CAP)) {
        target.data.admitted = true;
        run("UPDATE live_participants SET status='admitted', admitted_at=datetime('now') WHERE id=?", [target.data.pid]);
        send(target, { t: "admitted", peers: roster(d.roomId).filter(p => p.pid !== target.data.pid) });
        broadcast(d.roomId, { t: "peer-joined", peer: { pid: target.data.pid, name: target.data.name, title: target.data.title, role: target.data.role, state: target.data.state } }, target.data.pid);
      }
      pushLobby(d.roomId);
      break;
    }
    case "deny": {
      if (!isHost) return;
      const target = inRoom(d.roomId, false).find(c => c.data.pid === m.pid && !c.data.admitted);
      if (!target) return;
      target.data.settled = true;          // close() must not overwrite 'denied' via leaveRoom
      run("UPDATE live_participants SET status='denied' WHERE id=?", [target.data.pid]);
      send(target, { t: "denied" });
      try { target.close(); } catch { }
      CONNS.delete(target);
      pushLobby(d.roomId);
      break;
    }
    case "remove": {
      if (!isHost) return;
      const target = inRoom(d.roomId, false).find(c => c.data.pid === m.pid);
      if (!target) return;
      target.data.settled = true;          // close() must not overwrite 'removed' via leaveRoom
      target.data.admitted = false;
      run("UPDATE live_participants SET status='removed', left_at=datetime('now') WHERE id=?", [target.data.pid]);
      send(target, { t: "removed" });
      try { target.close(); } catch { }
      CONNS.delete(target);
      broadcast(d.roomId, { t: "peer-left", pid: target.data.pid });
      pushLobby(d.roomId);
      break;
    }
    case "mute": {
      if (!isHost) return;
      const target = inRoom(d.roomId).find(c => c.data.pid === m.pid && c.data.role !== "host");
      if (!target) return;
      send(target, { t: "cmd", action: m.on === false ? "unmute" : "mute" });
      break;
    }
    case "mute-all": {
      if (!isHost) return;
      for (const c of inRoom(d.roomId)) if (c.data.role !== "host") send(c, { t: "cmd", action: "mute" });
      break;
    }
    case "poll-new": {
      if (!isHost) return;
      const question = String(m.question || "").slice(0, 300).trim();
      const options = (Array.isArray(m.options) ? m.options : []).map(o => String(o).slice(0, 120).trim()).filter(Boolean).slice(0, 6);
      if (!question || options.length < 2) return send(ws, { t: "error", message: "A poll needs a question and at least 2 options" });
      const id = run("INSERT INTO live_polls (room_id,question,options,status) VALUES (?,?,?,'open')",
        [d.roomId, question, JSON.stringify(options)]).lastInsertRowid;
      broadcast(d.roomId, { t: "poll", poll: { id, question, options, status: "open" } });
      break;
    }
    case "poll-close": {
      if (!isHost) return;
      const poll = get("SELECT * FROM live_polls WHERE id=? AND room_id=?", [int0(m.pollId), d.roomId]);
      if (!poll || poll.status !== "open") return;
      const votes = all("SELECT choice, COUNT(*) c FROM live_poll_votes WHERE poll_id=? GROUP BY choice", [poll.id]);
      const counts = JSON.parse(poll.options || "[]").map((_, i) => votes.find(v => v.choice === i)?.c || 0);
      const total = counts.reduce((a, b) => a + b, 0);
      const results = { counts, total };
      run("UPDATE live_polls SET status='closed', closed_at=datetime('now'), results=? WHERE id=?", [JSON.stringify(results), poll.id]);
      broadcast(d.roomId, { t: "poll-results", poll: { id: poll.id, question: poll.question, options: JSON.parse(poll.options || "[]"), ...results } });
      break;
    }
    case "quiz-new": {
      if (!isHost) return;
      const question = String(m.question || "").slice(0, 300).trim();
      const options = (Array.isArray(m.options) ? m.options : []).map(o => String(o).slice(0, 120).trim()).filter(Boolean).slice(0, 6);
      const answerIdx = int0(m.answerIdx);
      const seconds = Math.min(180, Math.max(10, int0(m.seconds) || 30));
      if (!question || options.length < 2 || answerIdx < 0 || answerIdx >= options.length)
        return send(ws, { t: "error", message: "A quiz needs a question, 2+ options and a correct answer" });
      const id = run("INSERT INTO live_quizzes (room_id,question,options,answer_idx,duration_sec,status) VALUES (?,?,?,?,?,'open')",
        [d.roomId, question, JSON.stringify(options), answerIdx, seconds]).lastInsertRowid;
      broadcast(d.roomId, { t: "quiz", quiz: { id, question, options, durationSec: seconds, status: "open" } });
      armQuiz(d.roomId, id, seconds);
      break;
    }
    case "quiz-close": {
      if (!isHost) return;
      const quiz = get("SELECT * FROM live_quizzes WHERE id=? AND room_id=?", [int0(m.quizId), d.roomId]);
      if (!quiz || quiz.status !== "open") return;
      if (quizTimers.has(quiz.id)) { clearTimeout(quizTimers.get(quiz.id)); quizTimers.delete(quiz.id); }
      closeQuiz(d.roomId, quiz.id);
      break;
    }
    case "end": {
      if (!isHost) return;
      run("UPDATE live_rooms SET status='Ended', ended_at=datetime('now') WHERE id=? AND status != 'Ended'", [d.roomId]);
      run("UPDATE live_polls SET status='closed', closed_at=datetime('now'), results=COALESCE(results,'{}') WHERE room_id=? AND status='open'", [d.roomId]);
      run("UPDATE live_quizzes SET status='closed', closed_at=datetime('now'), results=COALESCE(results,'{}') WHERE room_id=? AND status='open'", [d.roomId]);
      run("UPDATE live_participants SET status='left', left_at=datetime('now') WHERE room_id=? AND status IN ('admitted','lobby')", [d.roomId]);
      for (const c of inRoom(d.roomId, false)) { c.data.settled = true; send(c, { t: "ended" }); }
      for (const c of inRoom(d.roomId, false)) { try { c.close(); } catch { } CONNS.delete(c); }
      break;
    }
    case "leave": {
      leaveRoom(ws);
      break;
    }
  }
}

function leaveRoom(ws) {
  const d = ws?.data;
  if (!d || !d.roomId || d.settled) return;   // remove/deny/end already wrote the final state
  if (d.admitted) {
    run("UPDATE live_participants SET status='left', left_at=datetime('now') WHERE id=?", [d.pid]);
    broadcast(d.roomId, { t: "peer-left", pid: d.pid });
  } else {
    run("UPDATE live_participants SET status='left', left_at=datetime('now') WHERE id=?", [d.pid]);
    pushLobby(d.roomId);
  }
  CONNS.delete(ws);
}

// ---------- hello / join ----------
function handleHello(ws, m) {
  const code = String(m.code || "").trim().toLowerCase();
  const name = String(m.name || "").slice(0, 60).trim() || "Guest";
  const title = String(m.title || "").slice(0, 30).trim() || null;
  const room = get("SELECT * FROM live_rooms WHERE code=?", [code]);
  if (!room) return send(ws, { t: "error", message: "This live class link is not valid." });
  if (room.status === "Ended") return send(ws, { t: "ended" });

  const user = bearerUser(m.bearer);
  const isHost = !!user && user.id === room.host_user_id;
  const role = isHost ? "host" : "guest";

  // host reconnect: retire the previous host socket for this room
  if (isHost) {
    const old = hostOf(room.id);
    if (old && old !== ws) { try { old.close(); } catch { } CONNS.delete(old); }
  }

  const pid = run("INSERT INTO live_participants (room_id,user_id,name,role,title,status,admitted_at) VALUES (?,?,?,?,?,?,?)",
    [room.id, user ? user.id : null, name, role, isHost ? (user.role || "Host") : title,
      isHost ? "admitted" : "lobby", isHost ? new Date().toISOString() : null]).lastInsertRowid;

  ws.data = {
    pid, roomId: room.id, role, name, title: isHost ? (user.role || "Host") : title,
    admitted: isHost, joinedAt: new Date().toISOString(), lastSeen: Date.now(),
    state: { mic: !!m.mic, cam: !!m.cam, hand: false, sharing: false },
  };
  CONNS.add(ws);

  if (isHost) {
    send(ws, { t: "joined", you: { pid, role, name, title: ws.data.title }, room: publicRoom(room), peers: roster(room.id).filter(p => p.pid !== pid) });
    broadcast(room.id, { t: "peer-joined", peer: { pid, name, title: ws.data.title, role: "host", state: ws.data.state } }, pid);
    pushLobby(room.id);
  } else {
    send(ws, { t: "waiting", you: { pid, name, title } });
    pushLobby(room.id);
  }
}

const publicRoom = (room) => ({
  code: room.code, title: room.title, status: room.status, host: room.host_name,
});

function int0(v) { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; }

// ---------- sweeper: reap dead links ----------
setInterval(() => {
  const now = Date.now();
  for (const ws of [...CONNS]) {
    if (!ws.data || now - ws.data.lastSeen > IDLE_MS) { try { ws.close(); } catch { } leaveRoom(ws); }
  }
}, SWEEP_MS);

// ---------- boot ----------
export function bootLiveWS() {
  if (booted) return;
  booted = true;
  try {
    Bun.serve({
      port: PORT,
      fetch(req, server) {
        const url = new URL(req.url);
        if (url.pathname === "/api/live-ws/health") return Response.json({ ok: true, service: "live-ws", ws: "/api/live-ws" });
        if (url.pathname === "/api/live-ws") {
          if (server.upgrade(req, { data: null })) return;
          return new Response("upgrade failed", { status: 400 });
        }
        return new Response("Not found", { status: 404 });
      },
      websocket: {
        open(ws) { ws.data = ws.data || null; },
        message(ws, message) {
          if (ws.data) ws.data.lastSeen = Date.now();
          let m; try { m = JSON.parse(String(message)); } catch { return; }
          if (m.t === "hello") return handleHello(ws, m);
          handleMessage(ws, m);
        },
        close(ws) { leaveRoom(ws); },
      },
    });
    console.log(`[live-ws] listening on :${PORT} (endpoint /api/live-ws)`);
  } catch (e) {
    booted = false;
    console.warn("[live-ws] boot failed:", e.message);
  }
}
