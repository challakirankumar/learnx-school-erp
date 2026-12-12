"use client";
// useLiveClassroom — one room's full realtime state: SSE event reducer,
// WebRTC full-mesh peer manager (2 transceivers/PC, replaceTrack for mute,
// camera-off and screen-share — no renegotiation), speaking detection,
// polls / timed-quiz state, presence, and host-only action helpers.
//
// Peer rule: the participant with the LOWER id always sends the offer — both
// sides learn the admitted list from the same `participants` broadcasts, so
// the mesh is deterministic without a coordinator.

import * as React from "react";
import {
  clearLiveSession, cmd, fetchRoomInfo, joinRoom, openEvents, savedSession,
  type LiveEventName, type PublicRoom, type StreamHandle,
} from "@/lib/school/live-client";

export type Phase = "loading" | "missing" | "prejoin" | "waiting" | "live" | "ended" | "denied" | "removed" | "left";
export type Part = { id: number; name: string; role: string; muted: boolean; video_on: boolean; hand: boolean; speaking?: boolean; presenting?: boolean };
export type WaitingP = { id: number; name: string; role: string; since: string };
export type Msg = { id: number; kind: "chat" | "system"; author: string | null; role?: string | null; body: string; created_at?: string };
export type QAItem = {
  id: number; author: string; body: string; status: "open" | "answered" | "dismissed";
  answer?: string | null; answered_by?: string | null; answered_at?: string | null;
  upvoters: number[]; created_at?: string;
};
export type PollActive = { id: number; question: string; options: string[]; anonymous: boolean; myVote: number | null };
export type PollResults = { poll: { id: number; question: string; options: string[]; anonymous: boolean }; counts: Record<string, number>; total: number; roster: { name: string; option_index: number }[] | null };
export type QuizCurrent = { quiz_id: number; idx: number; total: number; question_id: number; prompt: string; options: string[]; time_sec: number; ends_at: number };
export type QuizResults = { quiz_id: number; idx: number; counts: Record<string, number>; correct_index: number; answered: number; leaderboard: { rank: number; name: string; points: number }[]; next_in: number };
export type QuizFinal = { quiz_id: number; leaderboard: { rank: number; name: string; points: number; correct?: number }[]; per_participant: { name: string; points: number; correct: number; answered: number }[] };

type PeerEntry = {
  pc: RTCPeerConnection;
  audioS: RTCRtpSender;
  videoS: RTCRtpSender;
  stream: MediaStream; // created once at peer setup; tracks join it as they unmute
  pendingIce: RTCIceCandidateInit[];
};

const ICE: RTCConfiguration = {
  iceServers: [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }],
};

function normQa(row: any): QAItem {
  let ups: number[] = [];
  try { ups = JSON.parse(row.upvoters || "[]"); } catch { ups = []; }
  return { ...row, upvoters: ups };
}

export function useLiveClassroom(code: string) {
  const [phase, setPhase] = React.useState<Phase>("loading");
  const [room, setRoom] = React.useState<PublicRoom | null>(null);
  const [me, setMe] = React.useState<{ id: number; name: string; role: string; muted: boolean; video_on: boolean; hand: boolean; host: boolean } | null>(null);
  const [parts, setParts] = React.useState<Part[]>([]);
  const [waitingList, setWaitingList] = React.useState<WaitingP[]>([]);
  const [msgs, setMsgs] = React.useState<Msg[]>([]);
  const [qa, setQa] = React.useState<QAItem[]>([]);
  const [poll, setPoll] = React.useState<{ active: PollActive | null; live: { counts: Record<string, number>; total: number } | null; results: PollResults | null }>({ active: null, live: null, results: null });
  const [quiz, setQuiz] = React.useState<{
    meta: { id: number; title: string; total: number } | null;
    current: QuizCurrent | null; results: QuizResults | null; final: QuizFinal | null;
  }>({ meta: null, current: null, results: null, final: null });
  const [presenting, setPresenting] = React.useState(false);
  const [streamStatus, setStreamStatus] = React.useState<"connecting" | "online" | "reconnecting" | "offline">("connecting");
  const [streams, setStreams] = React.useState<Record<number, MediaStream>>({});
  const [peerStates, setPeerStates] = React.useState<Record<number, string>>({});
  const [localStream, setLocalStream] = React.useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = React.useState<MediaStream | null>(null);
  const [mediaNote, setMediaNote] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<{ text: string; panel?: "people" | "chat" | "qa" | "polls" | "quiz"; at: number } | null>(null);
  const [myQuizPicks, setMyQuizPicks] = React.useState<Record<number, number>>({});
  const setQuizPick = (questionId: number, choice: number) => setMyQuizPicks(prev => ({ ...prev, [questionId]: choice }));

  // refs mirror state for the peer/track managers (no stale closures)
  const meRef = React.useRef<any>(null);
  const phaseRef = React.useRef<Phase>("loading");
  const partsRef = React.useRef<Part[]>([]);
  const presentingRef = React.useRef(false);
  const peersRef = React.useRef<Map<number, PeerEntry>>(new Map());
  const localRef = React.useRef<{ stream: MediaStream | null; mic: MediaStreamTrack | null; cam: MediaStreamTrack | null }>({ stream: null, mic: null, cam: null });
  const screenRef = React.useRef<MediaStream | null>(null);
  const streamRef = React.useRef<StreamHandle | null>(null);
  const speakRef = React.useRef<{ timer?: any; last?: boolean; ac?: AudioContext | null }>({});
  const codeRef = React.useRef(code);

  React.useEffect(() => { meRef.current = me; }, [me]);
  React.useEffect(() => { phaseRef.current = phase; if (phase === "live") ensurePeers(); }, [phase]);
  React.useEffect(() => { partsRef.current = parts; if (phaseRef.current === "live") ensurePeers(); }, [parts]);
  React.useEffect(() => { presentingRef.current = presenting; }, [presenting]);

  /* ---------------- WebRTC mesh ---------------- */
  const sendSignal = (to: number, kind: "offer" | "answer" | "ice", data: any) => {
    cmd(codeRef.current, "/signal", { to, kind, data }).catch(() => { /* relay best-effort; UI shows peer state */ });
  };

  const applyLocal = (entry: PeerEntry) => {
    const p = presentingRef.current;
    const mic = localRef.current.mic;
    const cam = localRef.current.cam;
    const screenTrack = screenRef.current?.getVideoTracks?.()[0] ?? null;
    // Pick the senders of the NEGOTIATED transceivers (m-lined). Before any
    // negotiation that falls back to creation order (the offerer's own two).
    // The answerer's locally-added transceivers are never matched to the
    // offer's m-lines by Chrome, so after SRD the local tracks must be
    // re-attached to the newly negotiated senders — this pick does that.
    const pickSender = (kind: "audio" | "video"): RTCRtpSender | null => {
      const ts = entry.pc.getTransceivers();
      const negotiated = ts.filter(t => t.mid != null);
      const pool = negotiated.length ? negotiated : ts;
      return (pool.find(t => t.receiver?.track?.kind === kind) || {}).sender ?? null;
    };
    const aS = pickSender("audio") ?? entry.audioS;
    const vS = pickSender("video") ?? entry.videoS;
    try {
      aS.replaceTrack(mic ?? null);
      vS.replaceTrack(p ? (screenTrack ?? null) : (cam ?? null));
    } catch { /* mid-negotiation blip — retried on next toggle */ }
  };

  const ensurePeer = (pid: number): PeerEntry => {
    const existing = peersRef.current.get(pid);
    if (existing) return existing;
    const pc = new RTCPeerConnection(ICE);
    const entry: PeerEntry = {
      pc,
      audioS: pc.addTransceiver("audio", { direction: "sendrecv" }).sender,
      videoS: pc.addTransceiver("video", { direction: "sendrecv" }).sender,
      stream: new MediaStream(),
      pendingIce: [],
    };
    peersRef.current.set(pid, entry);
    applyLocal(entry);

    pc.onicecandidate = (e) => { if (e.candidate) sendSignal(pid, "ice", e.candidate.toJSON()); };
    pc.ontrack = (ev) => {
      wireIncoming(entry, ev.track);
      setStreams(prev => ({ ...prev, [pid]: entry.stream as MediaStream }));
    };
    // Chrome does not fire ontrack for locally-created transceivers at
    // SRD(answer) on the offerer side — wire those receivers via onunmute
    // (fires as soon as the remote actually starts sending on that m-line).
    for (const r of pc.getReceivers()) wireIncoming(entry, r.track);
    pc.onconnectionstatechange = () => {
      setPeerStates(prev => ({ ...prev, [pid]: pc.connectionState }));
      if (pc.connectionState === "failed") { teardownPeer(pid); }
    };

    const myId = meRef.current?.id ?? 0;
    if (myId && myId < pid) {
      pc.createOffer().then(async (offer) => {
        await pc.setLocalDescription(offer);
        sendSignal(pid, "offer", { type: offer.type, sdp: offer.sdp });
      }).catch(() => teardownPeer(pid));
    }
    return entry;
  };

  const wireIncoming = (entry: PeerEntry, track: MediaStreamTrack | null) => {
    if (!track) return;
    track.onunmute = () => {
      if (!entry.stream.getTracks().includes(track)) entry.stream.addTrack(track);
      setStreams(prev => ({ ...prev }));
    };
    if (track.muted === false && !entry.stream.getTracks().includes(track)) {
      entry.stream.addTrack(track);
      setStreams(prev => ({ ...prev }));
    }
  };

  const teardownPeer = (pid: number) => {
    const entry = peersRef.current.get(pid);
    if (!entry) return;
    try { entry.pc.close(); } catch { /* noop */ }
    peersRef.current.delete(pid);
    setStreams(prev => { const n = { ...prev }; delete n[pid]; return n; });
    setPeerStates(prev => { const n = { ...prev }; delete n[pid]; return n; });
  };

  const ensurePeers = () => {
    const my = meRef.current;
    if (!my || phaseRef.current !== "live") return;
    const ids = new Set(partsRef.current.filter(p => p.id !== my.id).map(p => p.id));
    for (const pid of ids) ensurePeer(pid);
    for (const pid of [...peersRef.current.keys()]) if (!ids.has(pid)) teardownPeer(pid);
  };

  const handleSignal = (from: number, kind: string, data: any) => {
    if (kind === "ice") {
      const entry = peersRef.current.get(from);
      if (!entry) return;
      if (entry.pc.remoteDescription) entry.pc.addIceCandidate(data).catch(() => { /* stale candidate */ });
      else entry.pendingIce.push(data);
      return;
    }
    const entry = ensurePeer(from);
    const pc = entry.pc;
    if (kind === "offer" && data?.sdp) {
      pc.setRemoteDescription(new RTCSessionDescription(data))
        .then(async () => {
          // Transceivers that SRD created for the offer's m-lines start
          // recvonly (JSEP) — flip them to sendrecv BEFORE answering, or the
          // answer says "I won't send" and this side's outgoing media never
          // flows even though tracks are attached to the senders.
          for (const t of pc.getTransceivers()) {
            if (t.mid != null && t.direction === "recvonly") t.direction = "sendrecv";
          }
          for (const c of entry.pendingIce.splice(0)) { try { await pc.addIceCandidate(c); } catch { } }
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignal(from, "answer", { type: answer.type, sdp: answer.sdp });
          applyLocal(entry); // re-attach local tracks to the NEGOTIATED senders
          for (const r of pc.getReceivers()) wireIncoming(entry, r.track);
        })
        .catch(() => teardownPeer(from));
    } else if (kind === "answer" && data?.sdp) {
      pc.setRemoteDescription(new RTCSessionDescription(data))
        .then(async () => {
          for (const c of entry.pendingIce.splice(0)) { try { await pc.addIceCandidate(c); } catch { } }
          applyLocal(entry); // negotiated senders now exist — re-attach
          for (const r of pc.getReceivers()) wireIncoming(entry, r.track);
        })
        .catch(() => teardownPeer(from));
    }
  };

  /* ---------------- local media ---------------- */
  const startMedia = async (): Promise<{ ok: boolean; note?: string }> => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: { width: 640, height: 360 } });
      localRef.current = { stream: s, mic: s.getAudioTracks()[0] ?? null, cam: s.getVideoTracks()[0] ?? null };
      setLocalStream(s);
      setMediaNote(null);
      for (const entry of peersRef.current.values()) applyLocal(entry);
      return { ok: true };
    } catch {
      let note = "No camera or mic available — you can still join, chat and answer.";
      try {
        const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
        localRef.current = { stream: audioOnly, mic: audioOnly.getAudioTracks()[0] ?? null, cam: null };
        setLocalStream(audioOnly);
        note = "No camera detected — joining with microphone only.";
        for (const entry of peersRef.current.values()) applyLocal(entry);
        setMediaNote(note);
        return { ok: true, note };
      } catch {
        setLocalStream(null);
        setMediaNote(note);
        return { ok: false, note };
      }
    }
  };

  const stopLocalMedia = () => {
    try { localRef.current.stream?.getTracks().forEach(t => t.stop()); } catch { }
    try { speakRef.current.ac?.close(); } catch { }
    if (speakRef.current.timer) clearInterval(speakRef.current.timer);
    speakRef.current = { ac: null, last: undefined };
    localRef.current = { stream: null, mic: null, cam: null };
    setLocalStream(null);
  };

  /* host: share the screen — the video sender swaps to the screen track for
     every peer (that IS the presentation), everyone else sees the stage switch. */
  const startScreenShare = async (): Promise<boolean> => {
    if (!meRef.current?.host) return false;
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      screenRef.current = s;
      setScreenStream(s);
      const track = s.getVideoTracks()[0];
      track?.addEventListener("ended", () => { void stopScreenShare(true); });
      presentingRef.current = true;
      setPresenting(true);
      for (const entry of peersRef.current.values()) applyLocal(entry);
      await cmd(code, "/screen", { on: true }).catch(() => { });
      return true;
    } catch { return false; }
  };
  const stopScreenShare = async (fromTrack = false) => {
    if (!presentingRef.current) return;
    presentingRef.current = false;
    setPresenting(false);
    try { screenRef.current?.getTracks().forEach(t => t.stop()); } catch { }
    screenRef.current = null;
    setScreenStream(null);
    for (const entry of peersRef.current.values()) applyLocal(entry);
    if (!fromTrack) await cmd(code, "/screen", { on: false }).catch(() => { });
  };

  /* speaking detection — local mic RMS with hysteresis (the raw level hovers
     near the threshold and would flap several times a second); published only
     on a settled change. */
  const startSpeakingWatch = () => {
    const mic = localRef.current.mic;
    if (!mic || speakRef.current.timer) return;
    try {
      const AC: any = window.AudioContext || (window as any).webkitAudioContext;
      const ac = new AC();
      const src = ac.createMediaStreamSource(new MediaStream([mic]));
      const an = ac.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      const buf = new Uint8Array(an.fftSize);
      speakRef.current.ac = ac;
      let lastFlip = 0;
      speakRef.current.timer = setInterval(() => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
        const rms = Math.sqrt(sum / buf.length);
        const nowOn = !!speakRef.current.last;
        const now = Date.now();
        let next = nowOn;
        if (!nowOn && rms > 0.06 && now - lastFlip > 1200) next = true;
        if (nowOn && rms < 0.022 && now - lastFlip > 1200) next = false;
        if (next !== nowOn) {
          lastFlip = now;
          speakRef.current.last = next;
          cmd(code, "/state", { speaking: next }).catch(() => { });
        }
      }, 700);
    } catch { /* analyser unavailable — no speaking ring, everything else works */ }
  };

  /* ---------------- SSE event reducer ---------------- */
  const onEvent = (name: LiveEventName, data: any) => {
    switch (name) {
      case "hello": {
        setRoom(prev => prev ? { ...prev, ...data.room } : { ...data.room, host_name: "Host", admitted: 0, waiting: 0 });
        setMe({ id: data.me.id, name: data.me.name, role: data.me.role, muted: data.me.muted, video_on: data.me.video_on, hand: data.me.hand, host: data.me.host });
        meRef.current = { ...data.me, host: data.me.host };
        setParts(data.participants.admitted || []);
        partsRef.current = data.participants.admitted || [];
        setWaitingList(data.participants.waiting || []);
        setMsgs(data.messages || []);
        setQa((data.qa || []).map(normQa));
        if (data.poll) setPoll({ active: { ...data.poll, myVote: data.poll.my_vote }, live: null, results: null });
        else setPoll({ active: null, live: null, results: null });
        if (data.quiz) {
          // exact resync: hello carries the live question (phase question), the
          // just-revealed results (phase results), or the last finished final —
          // so reconnects/refreshes land in the right view, never a stale one.
          const q = data.quiz;
          setQuiz(zz => ({
            meta: { id: q.id, title: q.title, total: q.state?.total || 0 },
            current: q.question && q.state?.phase === "question" ? q.question : null,
            results: q.results && q.state?.phase === "results" ? q.results : null,
            final: q.final || zz.final,
          }));
        } else {
          setQuiz(zz => ({ meta: null, current: null, results: null, final: zz.final }));
        }
        setPresenting(!!data.room.presenting);
        presentingRef.current = !!data.room.presenting;
        setPhase(data.me.status === "admitted" ? "live" : "waiting");
        if (data.me.status === "admitted") startSpeakingWatch();
        break;
      }
      case "participants": {
        setParts(data.admitted || []);
        partsRef.current = data.admitted || [];
        setWaitingList(data.waiting || []);
        break;
      }
      case "me": {
        if (data.status === "admitted") {
          setPhase("live");
          startSpeakingWatch();
          setNotice({ text: "You're in — the host admitted you", at: Date.now() });
        } else if (data.status === "denied") { finish("denied"); return; }
        else if (data.status === "removed") { finish("removed"); return; }
        if (data.force_muted) {
          try { if (localRef.current.mic) localRef.current.mic.enabled = false; } catch { }
          setMe(prev => prev ? { ...prev, muted: true } : prev);
          meRef.current = { ...meRef.current, muted: true };
        }
        if (data.voted) {
          setPoll(p => p.active ? { ...p, active: { ...p.active, myVote: data.voted.option_index } } : p);
        }
        break;
      }
      case "chat": setMsgs(m => [...m, data]); break;
      case "qa": setQa(q => [...q, normQa(data.item)]); break;
      case "qa_update": setQa(q => q.map(x => x.id === data.item.id ? normQa(data.item) : x)); break;
      case "qa_new": if (meRef.current?.host) setNotice({ text: `New question in Q&A`, panel: "qa", at: Date.now() }); break;
      case "poll":
        setPoll({ active: { ...data.poll, myVote: null }, live: null, results: null });
        setNotice({ text: "Poll started", panel: "polls", at: Date.now() });
        break;
      case "poll_live": if (meRef.current?.host) setPoll(p => ({ ...p, live: { counts: data.counts, total: data.total } })); break;
      case "poll_results":
        setPoll({ active: null, live: null, results: data });
        setNotice({ text: "Poll results are in", panel: "polls", at: Date.now() });
        break;
      case "quiz":
        setQuiz({ meta: data.quiz, current: null, results: null, final: null });
        setNotice({ text: "Quiz starting — get ready", panel: "quiz", at: Date.now() });
        break;
      case "quiz_question":
        setQuiz(q => ({ ...q, current: data, results: null }));
        setNotice({ text: `Question ${data.idx + 1} of ${data.total}`, panel: "quiz", at: Date.now() });
        break;
      case "quiz_results":
        setQuiz(q => ({ ...q, current: null, results: data }));
        setMyQuizPicks({});
        break;
      case "quiz_final":
        setQuiz(q => ({ ...q, current: null, results: null, final: data }));
        setNotice({ text: "Quiz finished — final scores", panel: "quiz", at: Date.now() });
        break;
      case "signal": handleSignal(data.from, data.kind, data.data); break;
      case "speaking": {
        // ephemeral light event — merge locally, no list refresh
        setParts(ps => ps.map(x => x.id === data.pid ? { ...x, speaking: !!data.on } : x));
        if (!data.on) break;
        const name = (partsRef.current.find(x => x.id === data.pid) || {} as any).name;
        break;
      }
      case "presentation": setPresenting(!!data.on); presentingRef.current = !!data.on; break;
      case "room": {
        if (data.status === "ended") { finish("ended"); return; }
        setRoom(prev => prev ? { ...prev, locked: data.locked ?? prev.locked, chat_open: data.chat_open ?? prev.chat_open } : prev);
        break;
      }
      case "hand_raised": if (meRef.current?.host) setNotice({ text: `${data.name} raised a hand`, panel: "people", at: Date.now() }); break;
    }
  };

  const finish = (p: Phase) => {
    streamRef.current?.close();
    streamRef.current = null;
    for (const pid of [...peersRef.current.keys()]) teardownPeer(pid);
    stopLocalMedia();
    try { screenRef.current?.getTracks().forEach(t => t.stop()); } catch { }
    screenRef.current = null;
    clearLiveSession(codeRef.current);
    setPhase(p);
  };

  /* ---------------- mount: room info + optional reattach ---------------- */
  React.useEffect(() => {
    let dead = false;
    (async () => {
      const info = await fetchRoomInfo(code);
      if (dead) return;
      if (!info) { setPhase("missing"); return; }
      setRoom(info);
      const ses = savedSession(code);
      if (ses && (ses.status === "admitted" || ses.status === "waiting") && info.status !== "ended") {
        // reattach (same tab reloaded / brief disconnect): server hello resyncs
        streamRef.current = openEvents(code, onEvent, s => setStreamStatus(s));
      } else {
        clearLiveSession(code);
        setPhase(info.status === "ended" ? "ended" : "prejoin");
      }
    })();
    return () => {
      dead = true;
      streamRef.current?.close();
      streamRef.current = null;
      for (const pid of [...peersRef.current.keys()]) teardownPeer(pid);
      stopLocalMedia();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  /* ---------------- actions ---------------- */
  const doJoin = async (displayName?: string) => {
    if (!room) return { ok: false, error: "Room not loaded yet" };
    try {
      const j = await joinRoom(code, displayName);
      streamRef.current = openEvents(code, onEvent, s => setStreamStatus(s));
      return { ok: true, status: j.status };
    } catch (e: any) {
      if (String(e?.message || "").match(/locked/i)) { setRoom(prev => prev ? { ...prev, locked: true } : prev); }
      return { ok: false, error: e?.message || "Could not join" };
    }
  };

  const setSelf = (patch: { muted?: boolean; video_on?: boolean; hand?: boolean }) => {
    const next = { ...meRef.current, ...patch };
    meRef.current = next;
    setMe(prev => prev ? { ...prev, ...patch } : prev);
    if (patch.muted !== undefined && localRef.current.mic) localRef.current.mic.enabled = !patch.muted;
    if (patch.video_on !== undefined && localRef.current.cam) localRef.current.cam.enabled = patch.video_on;
    return cmd(code, "/state", patch);
  };

  const leave = async () => {
    try { await cmd(code, "/leave", {}); } catch { /* already gone */ }
    finish("left");
  };

  const hostEnd = async () => {
    try { await cmd(code, "/end", {}); } catch { /* already ended */ }
    finish("ended");
  };

  return {
    phase, room, me, parts, waitingList, msgs, qa, poll, quiz, presenting,
    streamStatus, streams, peerStates, localStream, screenStream, mediaNote, notice, myQuizPicks, setQuizPick,
    debugPeers: () => [...peersRef.current.entries()].map(([pid, e]) => ({
      pid,
      sig: e.pc.signalingState,
      local: e.pc.localDescription ? e.pc.localDescription.type : null,
      remote: e.pc.remoteDescription ? e.pc.remoteDescription.type : null,
      senders: e.pc.getSenders().map(s => (s.track ? s.track.kind : "none")),
      receivers: e.pc.getReceivers().map(r => (r.track ? r.track.kind : "none")),
      recvDetail: e.pc.getReceivers().map(r => r.track ? { k: r.track.kind, muted: r.track.muted, rs: r.track.readyState } : null),
      transceivers: e.pc.getTransceivers().map(t => ({ mid: t.mid, dir: t.direction, cur: t.currentDirection, recvKind: t.receiver?.track?.kind ?? "?", hasTrack: !!t.sender.track })),
      streamTracks: e.stream ? e.stream.getTracks().map(t => t.kind) : [],
    })),
    doJoin, leave, hostEnd, setSelf, startMedia, startScreenShare, stopScreenShare,
    sendChat: (body: string) => cmd(code, "/chat", { body }),
    askQa: (body: string) => cmd(code, "/qa", { body }),
    upvoteQa: (id: number) => cmd(code, `/qa/${id}/upvote`, {}),
    answerQa: (id: number, body: string) => cmd(code, `/qa/${id}/answer`, { body }),
    dismissQa: (id: number) => cmd(code, `/qa/${id}/dismiss`, {}),
    createPoll: (p: { question: string; options: string[]; anonymous: boolean }) => cmd(code, "/polls", p as any),
    votePoll: (pollId: number, option_index: number) => cmd(code, `/polls/${pollId}/vote`, { option_index }),
    closePoll: (pollId: number) => cmd(code, `/polls/${pollId}/close`, {}),
    createQuiz: (q: { title: string; questions: any[] }) => cmd(code, "/quizzes", q as any),
    launchQuiz: (id: number) => cmd(code, `/quizzes/${id}/launch`, {}),
    closeQuiz: (id: number) => cmd(code, `/quizzes/${id}/close`, {}),
    answerQuiz: (quizId: number, question_id: number, choice: number) => cmd(code, `/quizzes/${quizId}/answer`, { question_id, choice }),
    admit: (participant_id: number) => cmd(code, "/admit", { participant_id }),
    admitAll: () => cmd(code, "/admit-all", {}),
    deny: (participant_id: number) => cmd(code, "/deny", { participant_id }),
    remove: (participant_id: number) => cmd(code, "/remove", { participant_id }),
    muteOne: (participant_id: number) => cmd(code, "/mute", { participant_id }),
    muteAll: () => cmd(code, "/mute", { all: true }),
    lockRoom: (locked: boolean) => cmd(code, "/lock", { locked }),
    chatLock: (open: boolean) => cmd(code, "/chat-lock", { open }),
  };
}
