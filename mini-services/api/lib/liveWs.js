// Live classroom realtime hub — WebSocket layer for /live-ws.
// Handles presence, WebRTC signalling relay (mesh), host control (admit/deny/
// mute/remove/lock/end), chat, polls, timed quizzes, Q&A and presentation sync.
// Persistence flows into the live_* tables via lib/db.js so the REST side and
// the LMS desk see the same truth.
import { WebSocketServer } from "ws";
import { all, get, run } from "./db.js";

const roomOfCode = (code) => get("SELECT * FROM live_classrooms WHERE code=?", [code]);
const partOfSid = (sid) => get("SELECT * FROM live_participants WHERE sid=?", [sid]);

class Hub {
  constructor() { this.socks = new Map(); } // sid -> { ws, code, participant }
  send(ws, msg) { try { ws.send(JSON.stringify(msg)); } catch { /* closing */ } }
  toSid(sid, msg) { const c = this.socks.get(sid); if (c) this.send(c.ws, msg); }
  roomSockets(code) { return [...this.socks.values()].filter(c => c.code === code); }
  broadcastRoom(code, msg, excludeSid) {
    for (const c of this.roomSockets(code)) {
      if (excludeSid && c.participant?.sid === excludeSid) continue;
      this.send(c.ws, msg);
    }
  }
  roster(code) {
    const rm = roomOfCode(code);
    if (!rm) return { admitted: [], waiting: [] };
    const admitted = all("SELECT id, sid, name, role, hand_raised, mic_on, cam_on, screen_sharing, joined_at FROM live_participants WHERE room_id=? AND state='admitted' ORDER BY role='host' DESC, id", [rm.id])
      .map(p => ({ ...p, hand_raised: !!p.hand_raised, mic_on: !!p.mic_on, cam_on: !!p.cam_on, screen_sharing: !!p.screen_sharing, connected: this.socks.has(p.sid) }));
    const waiting = all("SELECT id, sid, name, role, joined_at FROM live_participants WHERE room_id=? AND state='waiting' ORDER BY id", [rm.id]);
    return { admitted, waiting };
  }
  pushRoster(code) { this.broadcastRoom(code, { t: "roster", ...this.roster(code) }); }
}

export function liveWsAttach(server) {
  const hub = new Hub();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1 << 20 });
  server.on("upgrade", (req, socket, head) => {
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname !== "/live-ws") return; // other upgrades are not ours
      wss.handleUpgrade(req, socket, head, ws => wss.emit("connection", ws, req));
    } catch { try { socket.destroy(); } catch { /* noop */ } }
  });

  const hostOnly = (ctx, action) => {
    if (ctx.participant?.role !== "host") { hub.toSid(ctx.sid, { t: "error", error: `Only the host can ${action}.` }); return false; }
    return true;
  };
  const sysMsg = (roomId, name, text) =>
    run("INSERT INTO live_messages (room_id,participant_id,name,kind,text) VALUES (?,?,?,?,?)", [roomId, null, name, "system", text]);
  const event = (roomId, kind, actor, detail) =>
    run("INSERT INTO live_events (room_id,kind,actor_name,detail_json) VALUES (?,?,?,?)", [roomId, kind, actor, JSON.stringify(detail || {})]);

  wss.on("connection", (ws) => {
    let ctx = { sid: null, code: null, participant: null };
    let alive = true;
    const pong = () => { alive = true; };
    ws.on("pong", pong);

    const pingTimer = setInterval(() => {
      if (!alive) { try { ws.terminate(); } catch { /* noop */ } return; }
      alive = false; try { ws.ping(); } catch { /* noop */ }
    }, 25000);

    ws.on("message", raw => {
      let m; try { m = JSON.parse(String(raw)); } catch { return; }
      if (m.t === "ping") { hub.send(ws, { t: "pong" }); return; }

      if (m.t === "hello") {
        const part = partOfSid(String(m.sid || ""));
        if (!part) { hub.send(ws, { t: "error", error: "Session not recognised — please rejoin via the link." }); try { ws.close(); } catch { /* noop */ } return; }
        const rm = get("SELECT * FROM live_classrooms WHERE id=?", [part.room_id]);
        if (!rm || rm.status === "ended") { hub.send(ws, { t: "ended" }); try { ws.close(); } catch { /* noop */ } return; }
        ctx = { sid: part.sid, code: rm.code, participant: part };
        hub.socks.set(part.sid, { ws, code: rm.code, participant: part });
        run("UPDATE live_participants SET last_seen=datetime('now') WHERE sid=?", [part.sid]);
        const state = get("SELECT * FROM live_state WHERE room_id=?", [rm.id]) || {};
        hub.send(ws, {
          t: "welcome", you: { id: part.id, sid: part.sid, name: part.name, role: part.role, state: part.state },
          room: { code: rm.code, title: rm.title, host_name: rm.host_name, status: rm.status, locked: !!state.locked, muted_all: !!state.muted_all },
          presenting: state.presenting_kind ? { kind: state.presenting_kind, payload: JSON.parse(state.presenting_json || "{}") } : null,
          roster: hub.roster(rm.code),
        });
        // everyone in the room learns about the new joiner — waiting-room knocks
        // included, so the host sees "N waiting" the moment someone asks to join.
        hub.pushRoster(rm.code);
        return;
      }

      if (!ctx.sid || !hub.socks.has(ctx.sid)) return; // must hello first
      const part = ctx.participant;
      const rm = roomOfCode(ctx.code);
      if (!rm) return;
      const roomId = rm.id;
      const isHost = part.role === "host";

      switch (m.t) {
        /* ---- media / hand state ---- */
        case "state": {
          run("UPDATE live_participants SET mic_on=?, cam_on=?, screen_sharing=?, last_seen=datetime('now') WHERE sid=?",
            [m.mic ? 1 : 0, m.cam ? 1 : 0, m.screen ? 1 : 0, ctx.sid]);
          hub.broadcastRoom(ctx.code, { t: "peer-state", id: part.id, name: part.name, mic: !!m.mic, cam: !!m.cam, screen: !!m.screen, hand: !!m.hand }, ctx.sid);
          hub.toSid(ctx.sid, { t: "state-ack", mic: !!m.mic, cam: !!m.cam, screen: !!m.screen });
          return;
        }
        case "hand": {
          run("UPDATE live_participants SET hand_raised=? WHERE sid=?", [m.on ? 1 : 0, ctx.sid]);
          hub.broadcastRoom(ctx.code, { t: "hand", id: part.id, name: part.name, on: !!m.on });
          return;
        }
        /* ---- chat ---- */
        case "chat": {
          const text = String(m.text || "").slice(0, 800).trim();
          if (!text) return;
          const id = run("INSERT INTO live_messages (room_id,participant_id,name,kind,text) VALUES (?,?,?,?,?)",
            [roomId, part.id, part.name, "chat", text]).lastInsertRowid;
          hub.broadcastRoom(ctx.code, { t: "chat", id, name: part.name, role: part.role, text, at: new Date().toISOString() });
          return;
        }
        /* ---- WebRTC relay ---- */
        case "rtc": {
          const target = hub.socks.get(String(m.to || ""));
          if (!target || target.code !== ctx.code) return;
          hub.toSid(String(m.to), { t: "rtc", from: ctx.sid, fromId: part.id, data: m.data });
          return;
        }
        /* ---- Q&A ---- */
        case "qna-ask": {
          const text = String(m.text || "").slice(0, 500).trim();
          if (!text) return;
          const id = run("INSERT INTO live_qna (room_id,participant_id,author_name,question) VALUES (?,?,?,?)",
            [roomId, part.id, part.name, text]).lastInsertRowid;
          hub.broadcastRoom(ctx.code, { t: "qna", items: all("SELECT * FROM live_qna WHERE room_id=? ORDER BY answered, id DESC LIMIT 200", [roomId]) });
          return;
        }
        case "qna-answer": {
          if (!hostOnly(ctx, "answer questions")) return;
          const item = get("SELECT * FROM live_qna WHERE id=? AND room_id=?", [int(m.id), roomId]);
          if (!item) return;
          run("UPDATE live_qna SET answered=1, answer=?, answered_by=?, answered_at=datetime('now') WHERE id=?",
            [String(m.answer || "").slice(0, 600), part.name, item.id]);
          hub.broadcastRoom(ctx.code, { t: "qna", items: all("SELECT * FROM live_qna WHERE room_id=? ORDER BY answered, id DESC LIMIT 200", [roomId]) });
          return;
        }
        /* ---- polls ---- */
        case "poll-open": {
          if (!hostOnly(ctx, "launch a poll")) return;
          const question = String(m.question || "").slice(0, 300).trim();
          const options = (m.options || []).map(o => String(o).slice(0, 120).trim()).filter(Boolean).slice(0, 6);
          if (!question || options.length < 2) { hub.toSid(ctx.sid, { t: "error", error: "A poll needs a question and at least two options." }); return; }
          const id = run("INSERT INTO live_polls (room_id,question,options_json,status,created_by) VALUES (?,?,?,'open',?)",
            [roomId, question, JSON.stringify(options), part.name]).lastInsertRowid;
          event(roomId, "poll-open", part.name, { question });
          sysMsg(roomId, part.name, `Poll launched: ${question}`);
          hub.broadcastRoom(ctx.code, { t: "poll", poll: { id, question, options, status: "open", created_by: part.name } });
          return;
        }
        case "poll-vote": {
          const poll = get("SELECT * FROM live_polls WHERE id=? AND room_id=? AND status='open'", [int(m.pollId), roomId]);
          if (!poll) { hub.toSid(ctx.sid, { t: "error", error: "This poll is no longer open." }); return; }
          const idx = int(m.option, -1);
          if (idx < 0 || idx >= JSON.parse(poll.options_json).length) return;
          const existing = get("SELECT id FROM live_poll_votes WHERE poll_id=? AND participant_id=?", [poll.id, part.id]);
          if (existing) { run("UPDATE live_poll_votes SET option_index=?, voted_at=datetime('now') WHERE id=?", [idx, existing.id]); }
          else run("INSERT INTO live_poll_votes (poll_id,participant_id,option_index) VALUES (?,?,?)", [poll.id, part.id, idx]);
          const counts = all("SELECT option_index o, COUNT(*) c FROM live_poll_votes WHERE poll_id=? GROUP BY option_index", [poll.id]);
          hub.broadcastRoom(ctx.code, { t: "poll-voted", pollId: poll.id, voter: part.name });
          if (isHost) hub.toSid(ctx.sid, { t: "poll-results", pollId: poll.id, counts, voted: get("SELECT COUNT(DISTINCT participant_id) c FROM live_poll_votes WHERE poll_id=?", [poll.id]).c });
          return;
        }
        case "poll-close": {
          if (!hostOnly(ctx, "close the poll")) return;
          const poll = get("SELECT * FROM live_polls WHERE id=? AND room_id=?", [int(m.pollId), roomId]);
          if (!poll || poll.status === "closed") return;
          run("UPDATE live_polls SET status='closed', closed_at=datetime('now') WHERE id=?", [poll.id]);
          const counts = all("SELECT option_index o, COUNT(*) c FROM live_poll_votes WHERE poll_id=? GROUP BY option_index", [poll.id]);
          const voted = get("SELECT COUNT(DISTINCT participant_id) c FROM live_poll_votes WHERE poll_id=?", [poll.id]).c;
          event(roomId, "poll-close", part.name, { poll: poll.id });
          hub.broadcastRoom(ctx.code, { t: "poll-results", pollId: poll.id, counts, voted, closed: true });
          return;
        }
        /* ---- timed quiz ---- */
        case "quiz-open": {
          if (!hostOnly(ctx, "launch a quiz")) return;
          const title = String(m.title || "Class quiz").slice(0, 160).trim();
          const questions = (m.questions || []).slice(0, 20).map(q => ({
            q: String(q.q || "").slice(0, 400).trim(),
            options: (q.options || []).map(o => String(o).slice(0, 160)).slice(0, 5),
            answer: int(q.answer, -1), marks: Number(q.marks) > 0 ? Number(q.marks) : 1,
          })).filter(q => q.q && q.options.length >= 2);
          if (!questions.length) { hub.toSid(ctx.sid, { t: "error", error: "A quiz needs at least one question with two or more options." }); return; }
          const duration = Math.min(3600, Math.max(30, int(m.duration, 120)));
          const endsAt = Date.now() + duration * 1000;
          const id = run("INSERT INTO live_quizzes (room_id,title,questions_json,duration_sec,status,created_by,started_at) VALUES (?,?,?,?, 'running', ?, datetime('now'))",
            [roomId, title, JSON.stringify(questions), duration, part.name]).lastInsertRowid;
          event(roomId, "quiz-open", part.name, { title, questions: questions.length, duration });
          sysMsg(roomId, part.name, `Quiz started: ${title} — ${duration}s`);
          // participants get questions WITHOUT the answer key
          hub.broadcastRoom(ctx.code, { t: "quiz", quiz: { id, title, duration, endsAt, questions: questions.map(q => ({ q: q.q, options: q.options, marks: q.marks })) } }, ctx.sid);
          hub.toSid(ctx.sid, { t: "quiz-host", quiz: { id, title, duration, endsAt } });
          return;
        }
        case "quiz-answer": {
          const quiz = get("SELECT * FROM live_quizzes WHERE id=? AND room_id=? AND status='running'", [int(m.quizId), roomId]);
          if (!quiz) { hub.toSid(ctx.sid, { t: "error", error: "This quiz is no longer running." }); return; }
          if (get("SELECT id FROM live_quiz_attempts WHERE quiz_id=? AND participant_id=?", [quiz.id, part.id])) return; // one shot
          const key = JSON.parse(quiz.questions_json);
          const answers = Array.isArray(m.answers) ? m.answers.slice(0, key.length).map(a => int(a, -1)) : [];
          let score = 0, total = 0;
          key.forEach((k, i) => { total += k.marks; if (answers[i] === k.answer) score += k.marks; });
          run("INSERT INTO live_quiz_attempts (quiz_id,participant_id,answers_json,score) VALUES (?,?,?,?)",
            [quiz.id, part.id, JSON.stringify(answers), score]);
          hub.toSid(ctx.sid, { t: "quiz-ack", quizId: quiz.id, score, total });
          const submitted = get("SELECT COUNT(*) c FROM live_quiz_attempts WHERE quiz_id=?", [quiz.id]).c;
          hub.toSid([...hub.roomSockets(ctx.code)].find(c => c.participant?.role === "host")?.participant?.sid || "", { t: "quiz-progress", quizId: quiz.id, submitted });
          return;
        }
        case "quiz-close": {
          if (!hostOnly(ctx, "close the quiz")) return;
          const quiz = get("SELECT * FROM live_quizzes WHERE id=? AND room_id=?", [int(m.quizId), roomId]);
          if (!quiz || quiz.status === "closed") return;
          run("UPDATE live_quizzes SET status='closed', closed_at=datetime('now') WHERE id=?", [quiz.id]);
          const attempts = all(`SELECT a.score, p.name FROM live_quiz_attempts a JOIN live_participants p ON p.id=a.participant_id WHERE a.quiz_id=? ORDER BY a.score DESC`, [quiz.id]);
          const key = JSON.parse(quiz.questions_json);
          const total = key.reduce((s, k) => s + k.marks, 0);
          event(roomId, "quiz-close", part.name, { quiz: quiz.id, attempts: attempts.length });
          hub.broadcastRoom(ctx.code, { t: "quiz-results", quizId: quiz.id, title: quiz.title, total, leaderboard: attempts.map(a => ({ name: a.name, score: a.score })) });
          return;
        }
        /* ---- presentation ---- */
        case "present": {
          if (!hostOnly(ctx, "present")) return;
          const kind = ["video", "pdf", "slides", "link"].includes(m.kind) ? m.kind : "link";
          const payload = { name: String(m.name || "").slice(0, 160), url: String(m.url || "").slice(0, 600) };
          run(`INSERT INTO live_state (room_id, presenting_kind, presenting_json, updated_at) VALUES (?,?,?,datetime('now'))
            ON CONFLICT(room_id) DO UPDATE SET presenting_kind=?, presenting_json=?, updated_at=datetime('now')`,
            [roomId, kind, JSON.stringify(payload), kind, JSON.stringify(payload)]);
          if (m.materialId) run("INSERT OR IGNORE INTO live_materials (id, room_id, name, url, kind, added_by) VALUES (?,?,?,?,?,?)",
            [int(m.materialId), roomId, payload.name, payload.url, kind, part.name]);
          event(roomId, "present", part.name, payload);
          hub.broadcastRoom(ctx.code, { t: "present", kind, payload });
          return;
        }
        case "present-sync": {
          if (!hostOnly(ctx, "control the presentation")) return;
          hub.broadcastRoom(ctx.code, { t: "present-sync", state: m.state || {} }, ctx.sid);
          return;
        }
        case "present-stop": {
          if (!hostOnly(ctx, "stop the presentation")) return;
          run("UPDATE live_state SET presenting_kind=NULL, presenting_json=NULL, updated_at=datetime('now') WHERE room_id=?", [roomId]);
          hub.broadcastRoom(ctx.code, { t: "present-stop" });
          return;
        }
        /* ---- host control: waiting room, mute, remove ---- */
        case "admit": {
          if (!hostOnly(ctx, "admit participants")) return;
          const p = get("SELECT * FROM live_participants WHERE id=? AND room_id=? AND state='waiting'", [int(m.participantId), roomId]);
          if (!p) return;
          run("UPDATE live_participants SET state='admitted', admitted_at=datetime('now') WHERE id=?", [p.id]);
          event(roomId, "admit", part.name, { who: p.name });
          sysMsg(roomId, part.name, `${p.name} was admitted to the class`);
          hub.toSid(p.sid, { t: "admitted" });
          hub.pushRoster(ctx.code);
          return;
        }
        case "deny": {
          if (!hostOnly(ctx, "deny participants")) return;
          const p = get("SELECT * FROM live_participants WHERE id=? AND room_id=? AND state='waiting'", [int(m.participantId), roomId]);
          if (!p) return;
          run("UPDATE live_participants SET state='denied' WHERE id=?", [p.id]);
          event(roomId, "deny", part.name, { who: p.name });
          hub.toSid(p.sid, { t: "denied", error: "The host declined your request to join this class." });
          hub.pushRoster(ctx.code);
          setTimeout(() => { const c = hub.socks.get(p.sid); if (c) { try { c.ws.close(); } catch { /* noop */ } hub.socks.delete(p.sid); } }, 1500);
          return;
        }
        case "mute": { // host mutes a participant (or everyone)
          if (!hostOnly(ctx, "mute participants")) return;
          if (m.all) {
            run("UPDATE live_participants SET mic_on=0 WHERE room_id=? AND state='admitted' AND role<>'host'", [roomId]);
            run("UPDATE live_state SET muted_all=1, updated_at=datetime('now') WHERE room_id=?", [roomId]);
            event(roomId, "mute-all", part.name, {});
            for (const c of hub.roomSockets(ctx.code)) {
              if (c.participant?.role === "host") continue;
              hub.toSid(c.participant?.sid, { t: "force-mute" });
            }
          } else {
            const p = get("SELECT * FROM live_participants WHERE id=? AND room_id=? AND state='admitted'", [int(m.participantId), roomId]);
            if (!p || p.role === "host") return;
            run("UPDATE live_participants SET mic_on=0 WHERE id=?", [p.id]);
            event(roomId, "mute", part.name, { who: p.name });
            hub.toSid(p.sid, { t: "force-mute" });
          }
          hub.pushRoster(ctx.code);
          return;
        }
        case "unmute-request": { // host asks a participant to unmute (full control includes asking)
          if (!hostOnly(ctx, "request unmute")) return;
          const p = get("SELECT * FROM live_participants WHERE id=? AND room_id=? AND state='admitted'", [int(m.participantId), roomId]);
          if (!p) return;
          hub.toSid(p.sid, { t: "unmute-request", by: part.name });
          return;
        }
        case "remove": {
          if (!hostOnly(ctx, "remove participants")) return;
          const p = get("SELECT * FROM live_participants WHERE id=? AND room_id=? AND state IN ('admitted','waiting')", [int(m.participantId), roomId]);
          if (!p || p.role === "host") return;
          run("UPDATE live_participants SET state='removed' WHERE id=?", [p.id]);
          event(roomId, "remove", part.name, { who: p.name });
          sysMsg(roomId, part.name, `${p.name} was removed from the class`);
          hub.toSid(p.sid, { t: "removed", error: "The host removed you from this class." });
          hub.pushRoster(ctx.code);
          setTimeout(() => { const c = hub.socks.get(p.sid); if (c) { try { c.ws.close(); } catch { /* noop */ } hub.socks.delete(p.sid); } }, 1500);
          return;
        }
        case "lock": {
          if (!hostOnly(ctx, "lock the class")) return;
          const locked = m.on ? 1 : 0;
          run("UPDATE live_classrooms SET locked=? WHERE id=?", [locked, roomId]);
          run("UPDATE live_state SET locked=?, updated_at=datetime('now') WHERE room_id=?", [locked, roomId]);
          event(roomId, locked ? "lock" : "unlock", part.name, {});
          hub.broadcastRoom(ctx.code, { t: "locked", on: !!locked });
          return;
        }
        case "end": {
          if (!hostOnly(ctx, "end the class")) return;
          run("UPDATE live_classrooms SET status='ended', ended_at=datetime('now') WHERE id=?", [roomId]);
          event(roomId, "end", part.name, {});
          hub.broadcastRoom(ctx.code, { t: "ended" });
          setTimeout(() => { for (const c of hub.roomSockets(ctx.code)) { try { c.ws.close(); } catch { /* noop */ } } }, 2000);
          return;
        }
      }
    });

    ws.on("close", () => {
      clearInterval(pingTimer);
      if (ctx.sid) {
        hub.socks.delete(ctx.sid);
        const p = partOfSid(ctx.sid);
        if (p && p.state === "admitted") {
          run("UPDATE live_participants SET state='left', left_at=datetime('now'), mic_on=0, cam_on=0, screen_sharing=0, hand_raised=0 WHERE sid=?", [ctx.sid]);
          run("INSERT INTO live_messages (room_id,participant_id,name,kind,text) VALUES (?,?,?,?,?)",
            [p.room_id, p.id, p.name, "system", `${p.name} left the class`]);
          if (ctx.code) hub.pushRoster(ctx.code);
        } else if (p && p.state === "waiting" && ctx.code) {
          hub.pushRoster(ctx.code);
        }
      }
    });
    ws.on("error", () => { try { ws.close(); } catch { /* noop */ } });
  });

  console.log("[live-ws] attached at /live-ws");
  return hub;
}

function int(v, dflt = 0) { const n = parseInt(v, 10); return Number.isNaN(n) ? dflt : n; }
