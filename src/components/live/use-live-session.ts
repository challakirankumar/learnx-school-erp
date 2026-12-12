"use client";
// Live Digital Classrooms — session hook: WebSocket control plane (lobby,
// admit/deny, chat/Q&A, polls, quizzes, host commands) + WebRTC mesh data
// plane (audio/video tiles, host screen presentation).
//
// Transport: wss://<origin>/api/live-ws?XTransformPort=3002 through the
// gateway (Caddy) with an automatic same-host fallback to :3002 for the
// sandbox / dev origin, where Next.js cannot upgrade WebSockets itself.
import * as React from "react";

export type Role = "host" | "guest";
export type PeerInfo = {
  pid: number; name: string; title?: string | null; role: Role;
  state?: { mic: boolean; cam: boolean; hand: boolean; sharing: boolean };
};
export type ChatMsg = {
  id?: number; fromHost?: 0 | 1; sender: string; role?: string; title?: string | null;
  kind: "chat" | "question"; text: string; at?: string; mine?: boolean;
};
export type PollState = {
  id: number; question: string; options: string[]; status: "open" | "closed";
  counts?: number[]; total?: number; myVote?: number | null;
};
export type QuizState = {
  id: number; question: string; options: string[]; status: "open" | "closed";
  durationSec: number; endsAt?: number; myAnswer?: number | null; answeredCount?: number;
  correct?: number; answers?: { name: string; choice: number; correct: number; ms?: number }[];
};
export type Phase = "loading" | "prejoin" | "connecting" | "waiting" | "room" | "denied" | "removed" | "ended" | "error";
export type RemoteVideo = { pid: number; stream: MediaStream | null; screen: MediaStream | null };

const ICE: RTCConfiguration = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };

function wsCandidates(): string[] {
  const proto = typeof location !== "undefined" && location.protocol === "https:" ? "wss" : "ws";
  return [
    `${proto}://${location.host}/api/live-ws?XTransformPort=3002`, // gateway (Caddy query-port route)
    `ws://localhost:3002/api/live-ws`,                            // same-host fallback (sandbox/dev)
  ];
}

export type SessionActions = {
  ask: (name: string, title: string, mic: boolean, cam: boolean) => void;
  setMic: (on: boolean) => void;
  setCam: (on: boolean) => void;
  raiseHand: (on: boolean) => void;
  toggleShare: () => Promise<void>;
  sendChat: (text: string, question?: boolean) => void;
  vote: (pollId: number, choice: number) => void;
  answerQuiz: (quizId: number, choice: number) => void;
  admit: (pid: number) => void;
  admitAll: () => void;
  deny: (pid: number) => void;
  removePeer: (pid: number) => void;
  mutePeer: (pid: number, on: boolean) => void;
  muteAll: () => void;
  endMeeting: () => void;
  leave: () => void;
  createPoll: (question: string, options: string[]) => void;
  closePoll: (pollId: number) => void;
  createQuiz: (question: string, options: string[], answerIdx: number, seconds: number) => void;
  closeQuiz: (quizId: number) => void;
};

export function useLiveSession(code: string) {
  const [phase, setPhase] = React.useState<Phase>("loading");
  const [room, setRoom] = React.useState<any>(null);
  const [me, setMe] = React.useState<{ pid: number; role: Role; name: string; title?: string | null } | null>(null);
  const [peers, setPeers] = React.useState<PeerInfo[]>([]);
  const [lobby, setLobby] = React.useState<PeerInfo[]>([]);
  const [chat, setChat] = React.useState<ChatMsg[]>([]);
  const [poll, setPoll] = React.useState<PollState | null>(null);
  const [pollHistory, setPollHistory] = React.useState<PollState[]>([]);
  const [quiz, setQuiz] = React.useState<QuizState | null>(null);
  const [quizHistory, setQuizHistory] = React.useState<QuizState[]>([]);
  const [micOn, setMicOn] = React.useState(false);
  const [camOn, setCamOn] = React.useState(false);
  const [handUp, setHandUp] = React.useState(false);
  const [sharing, setSharing] = React.useState(false);
  const [localStream, setLocalStream] = React.useState<MediaStream | null>(null);
  const [mediaNote, setMediaNote] = React.useState<string | null>(null);
  const [remote, setRemote] = React.useState<Map<number, RemoteVideo>>(new Map());
  const [notice, setNotice] = React.useState<{ kind: "info" | "warn"; text: string } | null>(null);
  const [banner, setBanner] = React.useState<string | null>(null);
  const [peerNet, setPeerNet] = React.useState<Record<number, string>>({});
  const [leftSelf, setLeftSelf] = React.useState(false);

  const wsRef = React.useRef<WebSocket | null>(null);
  const localRef = React.useRef<MediaStream | null>(null);
  const myPid = React.useRef<number | null>(null);
  const pcs = React.useRef<Map<number, RTCPeerConnection>>(new Map());        // main audio/video
  const screenPcs = React.useRef<Map<number, RTCPeerConnection>>(new Map());  // host presentation
  const screenStream = React.useRef<MediaStream | null>(null);
  const roleRef = React.useRef<Role>("guest");
  const joinedRef = React.useRef(false);

  const send = React.useCallback((obj: any) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) { try { ws.send(JSON.stringify(obj)); } catch { } }
  }, []);

  const stateRef = React.useRef({ micOn: false, camOn: false, handUp: false, sharing: false });
  stateRef.current = { micOn, camOn, handUp, sharing };
  const publishState = React.useCallback(() => {
    const s = stateRef.current;
    send({ t: "state", state: { mic: s.micOn, cam: s.camOn, hand: s.handUp, sharing: s.sharing } });
  }, [send]);

  // ---------- remote entry bookkeeping ----------
  const upsertRemote = React.useCallback((pid: number, patch: Partial<RemoteVideo>) => {
    setRemote(prev => {
      const next = new Map(prev);
      const cur = next.get(pid) || { pid, stream: null, screen: null };
      next.set(pid, { ...cur, ...patch });
      return next;
    });
  }, []);

  const dropRemote = React.useCallback((pid: number) => {
    setRemote(prev => { const next = new Map(prev); next.delete(pid); return next; });
  }, []);

  // ---------- peer connection management ----------
  const wirePc = React.useCallback((pc: RTCPeerConnection, pid: number, isScreen: boolean) => {
    pc.onicecandidate = (e) => {
      if (e.candidate) send({ t: "signal", to: pid, data: { kind: "candidate", cand: e.candidate.toJSON(), screen: isScreen } });
    };
    pc.onconnectionstatechange = () => {
      setPeerNet(prev => ({ ...prev, [pid]: pc.connectionState }));
      if (pc.connectionState === "failed") { try { pc.restartIce(); } catch { } }
    };
    pc.ontrack = (e) => {
      const stream = e.streams[0] || new MediaStream([e.track]);
      if (isScreen) upsertRemote(pid, { screen: stream });
      else upsertRemote(pid, { stream });
    };
  }, [send, upsertRemote]);

  const ensureMainPc = React.useCallback((peer: { pid: number }, initiate: boolean) => {
    const pid = peer.pid;
    let pc = pcs.current.get(pid);
    if (pc) return pc;
    pc = new RTCPeerConnection(ICE);
    pcs.current.set(pid, pc);
    wirePc(pc, pid, false);
    const ls = localRef.current;
    if (ls && ls.getTracks().length) {
      for (const t of ls.getTracks()) { try { pc.addTrack(t, ls); } catch { } }
    } else {
      try { pc.addTransceiver("audio", { direction: "recvonly" }); pc.addTransceiver("video", { direction: "recvonly" }); } catch { }
    }
    if (initiate) {
      pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true }).then(async (offer) => {
        await pc!.setLocalDescription(offer);
        send({ t: "signal", to: pid, data: { kind: "offer", sdp: pc!.localDescription, screen: false } });
      }).catch(() => { });
    }
    return pc;
  }, [send, wirePc]);

  const closeScreenTo = React.useCallback((pid: number) => {
    const pc = screenPcs.current.get(pid);
    if (pc) { try { pc.close(); } catch { } screenPcs.current.delete(pid); upsertRemote(pid, { screen: null }); }
  }, [upsertRemote]);

  const stopShareInternal = React.useCallback(() => {
    for (const pid of [...screenPcs.current.keys()]) closeScreenTo(pid);
    screenStream.current?.getTracks().forEach(t => { try { t.stop(); } catch { } });
    screenStream.current = null;
    if (myPid.current) upsertRemote(myPid.current, { screen: null });
    setSharing(false);
  }, [closeScreenTo, upsertRemote]);

  const startShareTo = React.useCallback((targets: number[]) => {
    const ss = screenStream.current;
    if (!ss) return;
    if (myPid.current) upsertRemote(myPid.current, { screen: ss });
    for (const pid of targets) {
      if (screenPcs.current.has(pid)) continue;
      const pc = new RTCPeerConnection(ICE);
      screenPcs.current.set(pid, pc);
      wirePc(pc, pid, true);
      for (const t of ss.getTracks()) { try { pc.addTrack(t, ss); } catch { } }
      pc.createOffer().then(async (offer) => {
        await pc.setLocalDescription(offer);
        send({ t: "signal", to: pid, data: { kind: "offer", sdp: pc.localDescription, screen: true } });
      }).catch(() => { });
    }
  }, [send, wirePc, upsertRemote]);

  const handleServer = React.useCallback((m: any) => {
    switch (m.t) {
      case "joined": {
        myPid.current = m.you.pid; roleRef.current = m.you.role;
        setMe(m.you); setRoom(m.room); setPeers(m.peers || []);
        for (const p of m.peers || []) ensureMainPc(p, (myPid.current ?? 0) < p.pid);
        setPhase("room");
        break;
      }
      case "waiting": {
        myPid.current = m.you.pid; roleRef.current = "guest";
        setMe(m.you); setPhase("waiting");
        break;
      }
      case "admitted": {
        setPhase("room");
        setPeers(m.peers || []);
        for (const p of m.peers || []) ensureMainPc(p, (myPid.current ?? 0) < p.pid);
        break;
      }
      case "peer-joined": {
        setPeers(prev => prev.some(x => x.pid === m.peer.pid) ? prev : [...prev, m.peer]);
        ensureMainPc(m.peer, (myPid.current ?? 0) < m.peer.pid);
        if (m.peer.state?.sharing) startShareTo([m.peer.pid]);
        break;
      }
      case "peer-left": {
        setPeers(prev => prev.filter(p => p.pid !== m.pid));
        const main = pcs.current.get(m.pid); if (main) { try { main.close(); } catch { } pcs.current.delete(m.pid); }
        closeScreenTo(m.pid);
        dropRemote(m.pid);
        break;
      }
      case "peer-state": {
        setPeers(prev => prev.map(p => p.pid === m.pid ? { ...p, state: m.state } : p));
        if (m.state?.sharing && roleRef.current === "host" && screenStream.current) {
          startShareTo([m.pid]); // viewer joined while presenting — extend the mesh
        }
        break;
      }
      case "lobby": setLobby(m.waiting || []); break;
      case "chat": setChat(prev => [...prev.slice(-199), m.msg]); break;
      case "poll": {
        setPoll({ ...m.poll, myVote: null }); setQuiz(null);
        setNotice({ kind: "info", text: "New poll from the host — open Activities to vote" });
        break;
      }
      case "poll-tally": {
        setPoll(prev => prev && prev.id === m.pollId ? { ...prev, counts: m.counts, total: m.total } : prev);
        break;
      }
      case "poll-results": {
        const closed: PollState = { ...m.poll, status: "closed" };
        setPollHistory(prev => [closed, ...prev].slice(0, 12));
        setPoll(prev => prev && prev.id === closed.id ? { ...prev, status: "closed", counts: closed.counts, total: closed.total } : prev);
        break;
      }
      case "quiz": {
        setQuiz({ ...m.quiz, endsAt: Date.now() + m.quiz.durationSec * 1000, myAnswer: null }); setPoll(null);
        setNotice({ kind: "info", text: "Quick quiz launched — answer in Activities" });
        break;
      }
      case "quiz-tally": {
        setQuiz(prev => prev && prev.id === m.quizId ? { ...prev, answeredCount: m.answered } as QuizState : prev);
        break;
      }
      case "quiz-results": {
        const closed: QuizState = { ...m.quiz, status: "closed" };
        setQuizHistory(prev => [closed, ...prev].slice(0, 12));
        setQuiz(prev => prev && prev.id === closed.id ? { ...prev, status: "closed", correct: closed.correct, answers: closed.answers } : prev);
        break;
      }
      case "cmd": {
        if (m.action === "mute") {
          setMicOn(false);
          localRef.current?.getAudioTracks().forEach(t => { t.enabled = false; });
          setTimeout(() => publishState(), 30);
          setNotice({ kind: "warn", text: "The host muted your microphone" });
        } else if (m.action === "unmute") {
          if (localRef.current?.getAudioTracks().length) {
            setMicOn(true);
            localRef.current.getAudioTracks().forEach(t => { t.enabled = true; });
            setTimeout(() => publishState(), 30);
            setNotice({ kind: "info", text: "The host unmuted your microphone" });
          } else {
            setNotice({ kind: "warn", text: "The host asked you to unmute, but no microphone is available" });
          }
        }
        break;
      }
      case "denied": setPhase("denied"); cleanup(); break;
      case "removed": setPhase("removed"); cleanup(); break;
      case "ended": setLeftSelf(false); setPhase("ended"); cleanup(); break;
      case "error": setBanner(m.message || "Something went wrong"); break;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ensureMainPc, startShareTo, closeScreenTo, dropRemote, send]);

  function cleanup() {
    try { wsRef.current?.close(); } catch { }
    wsRef.current = null;
  }

  const connectWs = React.useCallback((name: string, title: string, mic: boolean, cam: boolean, bearer: string | null) => {
    setPhase("connecting");
    const candidates = wsCandidates();
    let idx = 0;
    let settled = false;

    const tryNext = () => {
      if (idx >= candidates.length) {
        if (!settled) { setPhase("error"); setBanner("Cannot reach the live classroom service. Please retry."); }
        return;
      }
      const url = candidates[idx++];
      let ws: WebSocket;
      try { ws = new WebSocket(url); } catch { tryNext(); return; }
      let opened = false;
      const timer = setTimeout(() => { if (!opened) { try { ws.close(); } catch { } } }, 2600);
      ws.onopen = () => {
        opened = true; settled = true; clearTimeout(timer);
        wsRef.current = ws;
        send({ t: "hello", code, name, title, mic, cam, bearer });
        joinedRef.current = true;
        const hb = setInterval(() => send({ t: "hb" }), 20_000);
        (ws as any).__hb = hb;
      };
      ws.onmessage = (ev) => { try { handleServer(JSON.parse(ev.data)); } catch { } };
      ws.onclose = () => {
        if (wsRef.current === ws) {
          // the ACTIVE socket closed after handshake — surface a reconnect prompt
          const hb = (ws as any).__hb; if (hb) clearInterval(hb);
          wsRef.current = null;
          if (joinedRef.current) { setPhase("error"); setBanner("Connection lost. Refresh the page to rejoin."); }
        } else if (!opened) {
          tryNext();                         // this candidate failed before handshake — try the next URL
        }
      };
      ws.onerror = () => { if (!opened) { try { ws.close(); } catch { } } };
    };
    tryNext();
  }, [code, send, handleServer]);

  // ---------- actions ----------
  const ask = React.useCallback((name: string, title: string, mic: boolean, cam: boolean) => {
    setMicOn(mic); setCamOn(cam);
    (async () => {
      let stream: MediaStream | null = null;
      if (mic || cam) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: mic || undefined, video: cam || undefined });
          setMediaNote(null);
        } catch {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            setMediaNote("Camera unavailable — joining with microphone only.");
            setCamOn(false);
          } catch {
            stream = null;
            setMediaNote("No camera or microphone available — you can still join, chat, vote and answer.");
            setMicOn(false); setCamOn(false);
          }
        }
      }
      if (stream) {
        stream.getAudioTracks().forEach(t => { t.enabled = mic; });
        stream.getVideoTracks().forEach(t => { t.enabled = cam; });
        localRef.current = stream;
        setLocalStream(stream);
      }
      const bearer = typeof window !== "undefined" ? localStorage.getItem("learnx_token") : null;
      connectWs(name, title, stream ? mic : false, stream ? cam : false, bearer);
    })();
  }, [connectWs]);

  const actions: SessionActions = React.useMemo(() => ({
    ask,
    setMic: (on) => {
      setMicOn(on);
      localRef.current?.getAudioTracks().forEach(t => { t.enabled = on; });
      setTimeout(() => publishState(), 30);
    },
    setCam: (on) => {
      setCamOn(on);
      localRef.current?.getVideoTracks().forEach(t => { t.enabled = on; });
      setTimeout(() => publishState(), 30);
    },
    raiseHand: (on) => {
      setHandUp(on);
      setTimeout(() => publishState(), 30);
    },
    toggleShare: async () => {
      if (stateRef.current.sharing) { stopShareInternal(); setTimeout(() => publishState(), 30); return; }
      try {
        const ss = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        screenStream.current = ss;
        ss.getVideoTracks()[0]?.addEventListener("ended", () => { stopShareInternal(); setTimeout(() => publishState(), 30); });
        setSharing(true);
        startShareTo(peers.map(p => p.pid));
        setTimeout(() => publishState(), 30);
      } catch {
        setNotice({ kind: "warn", text: "Screen share was blocked. Allow screen recording for this tab in your browser, then try again." });
      }
    },
    sendChat: (text, question) => send({ t: "chat", text, question: !!question }),
    vote: (pollId, choice) => { send({ t: "vote", pollId, choice }); setPoll(prev => prev && prev.id === pollId ? { ...prev, myVote: choice } : prev); },
    answerQuiz: (quizId, choice) => { send({ t: "quiz-answer", quizId, choice, ms: 0 }); setQuiz(prev => prev && prev.id === quizId ? { ...prev, myAnswer: choice } : prev); },
    admit: (pid) => send({ t: "admit", pid }),
    admitAll: () => send({ t: "admit-all" }),
    deny: (pid) => send({ t: "deny", pid }),
    removePeer: (pid) => send({ t: "remove", pid }),
    mutePeer: (pid, on) => send({ t: "mute", pid, on }),
    muteAll: () => send({ t: "mute-all" }),
    endMeeting: () => send({ t: "end" }),
    leave: () => { send({ t: "leave" }); setLeftSelf(true); setTimeout(() => { setPhase("ended"); }, 150); cleanup(); },
    createPoll: (question, options) => send({ t: "poll-new", question, options }),
    closePoll: (pollId) => send({ t: "poll-close", pollId }),
    createQuiz: (question, options, answerIdx, seconds) => send({ t: "quiz-new", question, options, answerIdx, seconds }),
    closeQuiz: (quizId) => send({ t: "quiz-close", quizId }),
  }), [ask, send, peers, publishState, startShareTo, stopShareInternal]);

  React.useEffect(() => () => {
    // unmount: release media + close every connection
    try { wsRef.current?.close(); } catch { }
    localRef.current?.getTracks().forEach(t => { try { t.stop(); } catch { } });
    screenStream.current?.getTracks().forEach(t => { try { t.stop(); } catch { } });
    for (const pc of [...pcs.current.values(), ...screenPcs.current.values()]) { try { pc.close(); } catch { } }
  }, []);

  return {
    phase, room, me, peers, lobby, chat, poll, pollHistory, quiz, quizHistory,
    micOn, camOn, handUp, sharing, localStream, mediaNote, remote, notice, banner, peerNet, leftSelf,
    setNotice, actions, isHost: me?.role === "host",
  };
}
