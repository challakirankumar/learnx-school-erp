"use client";
/* Live classroom room — Google-Meet-style meeting space on the public join link.
   Phases: prejoin → waiting (host admits) → meeting | denied | removed | ended.
   Realtime over /live-ws (same-origin via Caddy XTransformPort; dev: direct :3001).
   WebRTC mesh for audio/video/screen; view-only fallback when media is denied. */
import * as React from "react";
import {
  Mic, MicOff, Video, VideoOff, ScreenShare, ScreenShareOff, Hand, MessageSquare, Users as UsersIcon,
  LayoutGrid, HelpCircle, PhoneOff, Send, X, Plus, Trash2, Lock, Unlock, Presentation, BarChart3,
  Loader2, CheckCircle2, Radio, Copy, Clock, Crown, Volume2, VolumeX,
} from "lucide-react";
import { api } from "@/lib/school/api";

type Phase = "loading" | "prejoin" | "joining" | "waiting" | "meeting" | "denied" | "removed" | "ended";
type Peer = { pc: RTCPeerConnection; stream: MediaStream; making: boolean };

const ICE = { iceServers: [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }] };
const COLORS = ["#6D6370", "#273FA8", "#0E7C66", "#B45309", "#7C3AED", "#BE185D", "#0F766E", "#9333EA"];

function initials(name: string) { return (name || "?").split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase(); }
function colorFor(name: string) { let h = 0; for (const c of name || "x") h = (h * 31 + c.charCodeAt(0)) % 997; return COLORS[h % COLORS.length]; }
function wsUrl(sid: string) {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  // dev (Next :3000) has no ws proxy — talk to the api service directly;
  // everywhere else (Caddy / published gateway) route with XTransformPort.
  if (location.port === "3000") return `${proto}://${location.hostname}:3001/live-ws?sid=${encodeURIComponent(sid)}`;
  return `${proto}://${location.host}/live-ws?XTransformPort=3001&sid=${encodeURIComponent(sid)}`;
}

export default function LiveRoom({ code }: { code: string }) {
  const [phase, setPhase] = React.useState<Phase>("loading");
  const [room, setRoom] = React.useState<any>(null);
  const [fatal, setFatal] = React.useState("");
  const [name, setName] = React.useState("");
  const [me, setMe] = React.useState<any>(null); // { id, sid, name, role }
  const [roster, setRoster] = React.useState<any>({ admitted: [], waiting: [] });
  const [locked, setLocked] = React.useState(false);
  const [toasts, setToasts] = React.useState<{ id: number; text: string; tone: string }[]>([]);
  const [panel, setPanel] = React.useState<null | "chat" | "people" | "activities" | "qna">(null);
  const [messages, setMessages] = React.useState<any[]>([]);
  const [poll, setPoll] = React.useState<any>(null);          // open poll
  const [pollResults, setPollResults] = React.useState<any>(null);
  const [voted, setVoted] = React.useState<number | null>(null);
  const [quiz, setQuiz] = React.useState<any>(null);           // running quiz (participant view)
  const [quizHost, setQuizHost] = React.useState<any>(null);   // running quiz (host monitor)
  const [quizResults, setQuizResults] = React.useState<any>(null);
  const [qna, setQna] = React.useState<any[]>([]);
  const [presenting, setPresenting] = React.useState<any>(null); // {kind, payload}
  const [micOn, setMicOn] = React.useState(false);
  const [camOn, setCamOn] = React.useState(false);
  const [screenOn, setScreenOn] = React.useState(false);
  const [handOn, setHandOn] = React.useState(false);
  const [peers, setPeers] = React.useState<Record<number, Peer>>({});
  const [localStream, setLocalStream] = React.useState<MediaStream | null>(null);
  const [mediaErr, setMediaErr] = React.useState("");

  const wsRef = React.useRef<WebSocket | null>(null);
  const meRef = React.useRef<any>(null);
  const peersRef = React.useRef<Record<number, Peer>>({});
  const localRef = React.useRef<MediaStream | null>(null);
  const screenRef = React.useRef<MediaStream | null>(null);
  const camTrackRef = React.useRef<MediaStreamTrack | null>(null); // camera OR screen video track
  const micTrackRef = React.useRef<MediaStreamTrack | null>(null);
  const rosterRef = React.useRef<any>({ admitted: [], waiting: [] });
  const selfVideo = React.useRef<HTMLVideoElement | null>(null);

  const isHost = me?.role === "host";
  const send = (m: any) => { if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(JSON.stringify(m)); };
  const toast = (text: string, tone = "info") => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t.slice(-3), { id, text, tone }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 5000);
  };

  /* ---------- pre-join: room info ---------- */
  React.useEffect(() => {
    let dead = false;
    api<any>(`/live/${code}`).then(r => { if (!dead) { setRoom(r.room); setPhase("prejoin"); } })
      .catch(e => { if (!dead) { setFatal(e.message); setPhase("denied"); } });
    return () => { dead = true; };
  }, [code]);

  /* ---------- join ---------- */
  const join = async (asHost: boolean) => {
    setPhase("joining");
    try {
      const hostToken = asHost ? localStorage.getItem("learnx_token") : null;
      const r = await api<any>(`/live/${code}/join`, { method: "POST", body: JSON.stringify({ name: name || "Guest", host_token: hostToken }) });
      setMe({ id: r.participant.id, sid: r.sid, name: r.participant.name, role: r.role });
      meRef.current = { id: r.participant.id, sid: r.sid, name: r.participant.name, role: r.role };
      setPhase(r.state === "admitted" ? "meeting" : "waiting");
      if (r.state !== "admitted") toast("You're in the waiting room — the host will let you in.", "wait");
      connectWs(r.sid);
    } catch (e: any) {
      setFatal(e.message); setPhase("denied");
    }
  };

  /* ---------- websocket ---------- */
  const connectWs = (sid: string) => {
    const ws = new WebSocket(wsUrl(sid));
    wsRef.current = ws;
    ws.onopen = () => ws.send(JSON.stringify({ t: "hello", sid })); // register with the hub
    ws.onmessage = ev => {
      let m: any; try { m = JSON.parse(ev.data); } catch { return; }
      handleMsg(m);
    };
    ws.onclose = () => {
      // meeting ended or dropped: the ended/removed messages arrive first and set the phase
      setPhase(p => (p === "meeting" || p === "waiting") ? "ended" : p);
    };
    setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: "ping" })); }, 20000);
  };

  const handleMsg = (m: any) => {
    switch (m.t) {
      case "welcome": {
        setRoster(m.roster); rosterRef.current = m.roster;
        setLocked(!!m.room?.locked);
        if (m.presenting) setPresenting(m.presenting);
        if (meRef.current?.role === "host" && m.roster?.waiting?.length) toast(`${m.roster.waiting.length} waiting to join`, "wait");
        // hydrate chat + Q&A history so late joiners see the room's context
        api<any>(`/live/${code}/messages`).then(r => setMessages((r.messages || []).map((x: any) => ({ id: x.id, name: x.name, role: x.role || x.kind === "system" ? "system" : "guest", kind: x.kind, text: x.text })))).catch(() => { });
        api<any>(`/live/${code}/qna`).then(r => setQna(r.qna || [])).catch(() => { });
        break;
      }
      case "roster": {
        setRoster(m); rosterRef.current = m;
        syncPeers(m.admitted.filter((p: any) => p.connected && p.id !== meRef.current?.id));
        break;
      }
      case "admitted": { setPhase("meeting"); toast("The host admitted you to the class.", "ok"); break; }
      case "denied": { setFatal(m.error || "The host declined your request."); setPhase("denied"); break; }
      case "removed": { setFatal(m.error || "The host removed you from this class."); setPhase("removed"); break; }
      case "ended": { setPhase("ended"); wsRef.current?.close(); break; }
      case "locked": { setLocked(m.on); toast(m.on ? "The host locked the class — no new joiners." : "The class is unlocked.", "info"); break; }
      case "chat": { setMessages(ms => [...ms, m]); break; }
      case "hand": { if (m.on && m.id !== meRef.current?.id) toast(`✋ ${m.name} raised their hand`, "info"); break; }
      case "force-mute": {
        setMicOn(false); muteLocalMic(false);
        toast("The host muted your microphone.", "mute");
        break;
      }
      case "unmute-request": { toast(`The host invites you to unmute (${m.by}).`, "info"); break; }
      case "poll": { setPoll(m.poll); setVoted(null); setPollResults(null); toast(`📊 Poll: ${m.poll.question}`, "poll"); if (meRef.current?.role === "host") setPanel("activities"); break; }
      case "poll-voted": { if (meRef.current?.role === "host") toast(`${m.voter} voted`, "info"); break; }
      case "poll-results": { setPollResults({ pollId: m.pollId, counts: m.counts, voted: m.voted, closed: !!m.closed }); break; }
      case "quiz": { setQuiz(m.quiz); setQuizResults(null); toast(`⏱️ Quiz: ${m.quiz.title} — ${Math.round((m.quiz.endsAt - Date.now()) / 1000)}s`, "quiz"); break; }
      case "quiz-host": { setQuizHost(m.quiz); setPanel("activities"); break; }
      case "quiz-progress": { setQuizHost((q: any) => q && q.id === m.quizId ? { ...q, submitted: m.submitted } : q); break; }
      case "quiz-ack": { setQuiz(null); toast(`Quiz submitted — you scored ${m.score}/${m.total}`, "ok"); break; }
      case "quiz-results": { setQuiz(null); setQuizHost(null); setQuizResults(m); break; }
      case "qna": { setQna(m.items || []); break; }
      case "present": { setPresenting({ kind: m.kind, payload: m.payload }); toast(`${m.payload.name} is presenting`, "info"); break; }
      case "present-sync": { setPresenting((p: any) => p ? { ...p, state: m.state } : p); break; }
      case "present-stop": { setPresenting(null); break; }
      case "peer-state": {
        setRoster((r: any) => ({ ...r, admitted: (r.admitted || []).map((p: any) => p.id === m.id ? { ...p, mic: m.mic, cam: m.cam, screen: m.screen, hand: m.hand } : p) }));
        break;
      }
      case "rtc": { handleRtc(m); break; }
      case "error": { toast(m.error, "err"); break; }
    }
  };

  /* ---------- WebRTC mesh ---------- */
  const handleRtc = async (m: any) => {
    const fromId = m.fromId;
    if (!fromId || fromId === meRef.current?.id) return;
    let peer: Peer | null | undefined = peersRef.current[fromId];
    if (m.data.type === "offer") {
      if (!peer) peer = addPeer(fromId, false);
      if (!peer) return;
      await peer.pc.setRemoteDescription(new RTCSessionDescription(m.data));
      const answer = await peer.pc.createAnswer();
      await peer.pc.setLocalDescription(answer);
      send({ t: "rtc", to: m.from, data: answer });
    } else if (m.data.type === "answer" && peer) {
      if (peer.pc.signalingState === "have-remote-offer" || peer.pc.signalingState === "have-local-offer") {
        try { await peer.pc.setRemoteDescription(new RTCSessionDescription(m.data)); } catch { /* glare */ }
      }
    } else if (m.data?.candidate && peer) {
      try { await peer.pc.addIceCandidate(new RTCIceCandidate(m.data)); } catch { /* late */ }
    }
  };

  const addPeer = (id: number, initiator: boolean): Peer | null => {
    if (peersRef.current[id]) return peersRef.current[id];
    try {
      const pc = new RTCPeerConnection(ICE);
      const stream = new MediaStream();
      const peer: Peer = { pc, stream, making: initiator };
      peersRef.current[id] = peer;
      // local tracks → remote side
      if (micTrackRef.current) pc.addTrack(micTrackRef.current, localRef.current || stream);
      if (camTrackRef.current) pc.addTrack(camTrackRef.current, screenRef.current || localRef.current || stream);
      pc.onicecandidate = e => { if (e.candidate) send({ t: "rtc", to: sidOf(id), data: e.candidate }); };
      pc.ontrack = e => {
        e.streams[0]?.getTracks().forEach(t => { if (!stream.getTracks().includes(t)) stream.addTrack(t); });
        setPeers({ ...peersRef.current });
      };
      pc.onconnectionstatechange = () => {
        if (["failed", "closed", "disconnected"].includes(pc.connectionState)) {
          delete peersRef.current[id];
          setPeers({ ...peersRef.current });
        }
      };
      setPeers({ ...peersRef.current });
      return peer;
    } catch { return null; }
  };

  const sidOf = (participantId: number) => rosterRef.current.admitted.find((p: any) => p.id === participantId)?.sid || "";

  const syncPeers = (others: any[]) => {
    // deterministic offer direction: lower participant id initiates
    for (const p of others) {
      const shouldInit = (meRef.current?.id ?? 0) < p.id;
      let peer: Peer | null | undefined = peersRef.current[p.id];
      if (!peer) peer = addPeer(p.id, shouldInit);
      if (peer && shouldInit && !peer.making && peer.pc.signalingState === "stable") {
        peer.making = true;
        peer.pc.createOffer().then(async offer => {
          await peer!.pc.setLocalDescription(offer);
          send({ t: "rtc", to: p.sid, data: offer });
        }).catch(() => { peer!.making = false; });
      }
    }
    for (const id of Object.keys(peersRef.current)) {
      if (!others.find((p: any) => p.id === Number(id))) {
        peersRef.current[Number(id)].pc.close();
        delete peersRef.current[Number(id)];
        setPeers({ ...peersRef.current });
      }
    }
  };

  /* ---------- local media ---------- */
  const muteLocalMic = (on: boolean) => {
    if (micTrackRef.current) micTrackRef.current.enabled = on;
  };
  const enableMic = async () => {
    if (micOn) { setMicOn(false); muteLocalMic(false); sendState(false, camOn, screenOn); return; }
    try {
      let track = micTrackRef.current;
      if (!track) {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true });
        track = s.getAudioTracks()[0];
        micTrackRef.current = track;
        localRef.current = s;
        setLocalStream(s);
        for (const [pid, p] of Object.entries(peersRef.current)) try { p.pc.addTrack(track, s); renegotiate(p, Number(pid)); } catch { /* */ }
      } else track.enabled = true;
      setMicOn(true); sendState(true, camOn, screenOn);
    } catch { setMediaErr("Microphone unavailable — joining in view-only mode."); toast("Microphone blocked by the browser.", "err"); }
  };
  const enableCam = async () => {
    if (camOn || screenOn) {
      setCamOn(false); setScreenOn(false);
      stopVideoTracks();
      sendState(false, false, false);
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true });
      const track = s.getVideoTracks()[0];
      camTrackRef.current = track;
      localRef.current = s;
      setLocalStream(s);
      setCamOn(true); sendState(micOn, true, false);
      for (const [pid, p] of Object.entries(peersRef.current)) try { p.pc.addTrack(track, s); renegotiate(p, Number(pid)); } catch { /* */ }
    } catch { setMediaErr("Camera unavailable — joining in view-only mode."); toast("Camera blocked by the browser.", "err"); }
  };
  const enableScreen = async () => {
    if (screenOn) { setScreenOn(false); stopVideoTracks(); sendState(micOn, camOn, false); return; }
    try {
      const s = await (navigator.mediaDevices as any).getDisplayMedia({ video: true, audio: false });
      const track = s.getVideoTracks()[0];
      track.onended = () => { setScreenOn(false); stopVideoTracks(); sendState(micOn, camOn, false); };
      // replace camera track on all senders (or add)
      for (const [pid, p] of Object.entries(peersRef.current)) {
        const sender = p.pc.getSenders().find(sn => sn.track?.kind === "video");
        if (sender) try { await sender.replaceTrack(track); } catch { /* */ }
        else try { p.pc.addTrack(track, s); renegotiate(p, Number(pid)); } catch { /* */ }
      }
      screenRef.current = s;
      camTrackRef.current = track;
      setLocalStream(s);
      setScreenOn(true); setCamOn(false);
      sendState(micOn, false, true);
      toast("You're sharing your screen.", "ok");
    } catch { toast("Screen share was cancelled.", "info"); }
  };
  const stopVideoTracks = () => {
    screenRef.current?.getTracks().forEach(t => t.stop()); screenRef.current = null;
    localRef.current?.getVideoTracks().forEach(t => t.stop()); // audio track (mic) is untouched
    camTrackRef.current = null;
    for (const p of Object.values(peersRef.current)) {
      const sender = p.pc.getSenders().find(sn => sn.track?.kind === "video");
      if (sender) try { sender.replaceTrack(null); } catch { /* */ }
    }
    if (!micTrackRef.current?.enabled) setLocalStream(null);
  };
  const renegotiate = async (p: Peer, peerId: number) => {
    try {
      const offer = await p.pc.createOffer();
      await p.pc.setLocalDescription(offer);
      send({ t: "rtc", to: sidOf(peerId), data: offer });
    } catch { /* */ }
  };
  const sendState = (mic: boolean, cam: boolean, screen: boolean) => send({ t: "state", mic, cam, screen, hand: handOn });

  React.useEffect(() => { if (selfVideo.current && localStream) selfVideo.current.srcObject = localStream; }, [localStream, camOn, screenOn]);
  React.useEffect(() => {
    // cleanup on unmount
    return () => {
      try { wsRef.current?.close(); } catch { /* */ }
      for (const p of Object.values(peersRef.current)) try { p.pc.close(); } catch { /* */ }
      micTrackRef.current?.stop(); camTrackRef.current?.stop();
      screenRef.current?.getTracks().forEach(t => t.stop());
    };
  }, []);

  const leave = () => { try { wsRef.current?.close(); } catch { /* */ } window.close(); setPhase("ended"); };
  const hostEnd = () => send({ t: "end" });
  const toggleHand = () => { const on = !handOn; setHandOn(on); send({ t: "hand", on }); sendState(micOn, camOn, screenOn); };

  /* ================= RENDER ================= */
  if (phase === "loading") {
    return <Shell><div className="flex h-full items-center justify-center gap-3 text-white/70"><Loader2 className="h-5 w-5 animate-spin" /> Loading live class…</div></Shell>;
  }
  if (phase === "denied" || phase === "removed" || phase === "ended") {
    const map = {
      denied: { title: "You can't join this class", body: fatal || "This link was declined." },
      removed: { title: "Removed from the class", body: fatal || "The host removed you." },
      ended: { title: "This live class has ended", body: "Thanks for joining! You can close this window." },
    } as any;
    return (
      <Shell>
        <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/10"><Radio className="h-7 w-7 text-white/80" /></div>
          <h1 className="text-xl font-bold text-white">{map[phase].title}</h1>
          <p className="max-w-sm text-[13.5px] text-white/60">{map[phase].body}</p>
          <p className="mt-2 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-[12px] text-white/50">{room?.title || "Live class"}</p>
          <a href="/" className="mt-3 rounded-full bg-white px-5 py-2 text-[13px] font-bold text-lx-navy hover:bg-white/90">Go to LearnX</a>
        </div>
      </Shell>
    );
  }
  if (phase === "prejoin" || phase === "joining") {
    const asHost = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("host") === "1";
    return (
      <Shell>
        <div className="flex h-full items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl border border-white/10 bg-white/[0.06] p-7 shadow-2xl backdrop-blur">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-emerald-400"><span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />{room?.status === "live" ? "Live now" : "Ready to start"}</div>
            <h1 className="mt-2 text-[19px] font-bold leading-snug text-white">{room?.title}</h1>
            {room?.description && <p className="mt-1 text-[13px] text-white/60">{room.description}</p>}
            <p className="mt-1 text-[12px] text-white/40">Hosted by {room?.host_name} · {roster.admitted?.length || room?.live_count || 0} in the room</p>
            <div className="mt-5 space-y-3">
              {!asHost && (
                <label className="block">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-white/40">Your name</span>
                  <input autoFocus value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === "Enter" && name.trim() && join(false)}
                    placeholder="e.g. Aarav Mehta (Grade 7 A)"
                    className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-[14px] text-white placeholder:text-white/30 focus:border-emerald-400/60 focus:outline-none" />
                </label>
              )}
              {asHost && (
                <div className="rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-4 py-3 text-[12.5px] text-emerald-200">
                  Opening the <b>host console</b> — you'll get full controls: admit &amp; deny, mute, remove, present, poll, quiz and end.
                </div>
              )}
              <button onClick={() => join(asHost)} disabled={phase === "joining" || (!asHost && !name.trim())}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-[14px] font-bold text-white shadow-lg shadow-emerald-500/25 transition-all hover:bg-emerald-400 disabled:opacity-40">
                {phase === "joining" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />}
                {asHost ? "Open host console" : room?.waiting_room ? "Ask to join" : "Join now"}
              </button>
              {mediaErr && <p className="text-center text-[11.5px] text-amber-300/80">{mediaErr}</p>}
              <p className="text-center text-[11px] leading-snug text-white/35">
                {room?.waiting_room ? "The host admits each joiner — you'll wait in the waiting room first." : "You'll enter directly. Mic and camera stay off until you turn them on."}
              </p>
            </div>
          </div>
        </div>
      </Shell>
    );
  }
  if (phase === "waiting") {
    return (
      <Shell>
        <div className="flex h-full flex-col items-center justify-center gap-5 text-center">
          <div className="relative">
            <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-white/10 text-2xl font-bold text-white">{initials(name)}</div>
            <span className="absolute inset-0 animate-ping rounded-3xl border border-emerald-400/40" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white">You're in the waiting room</h1>
            <p className="mt-1 max-w-sm text-[13px] text-white/55">{room?.title} — the host ({room?.host_name}) will let you in shortly. Keep this window open.</p>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-[12px] text-white/50"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Waiting for the host…</div>
          <button onClick={leave} className="mt-2 rounded-full border border-white/15 px-5 py-2 text-[12.5px] font-semibold text-white/70 hover:bg-white/10">Cancel</button>
        </div>
      </Shell>
    );
  }

  /* ---------- meeting ---------- */
  const admitted = roster.admitted || [];
  const waiting = roster.waiting || [];
  const others = admitted.filter(p => p.id !== me?.id);
  const tiles = [{ ...(me || {}), mic: micOn, cam: camOn || screenOn, screen: screenOn, self: true }, ...others];
  const sharePct = (i: number) => pollResults?.counts?.find((c: any) => c.o === i)?.c || 0;
  const totalVotes = pollResults?.counts?.reduce((s: number, c: any) => s + c.c, 0) || 0;

  return (
    <Shell>
      {/* toasts */}
      <div className="pointer-events-none absolute left-1/2 top-4 z-40 flex -translate-x-1/2 flex-col items-center gap-2">
        {toasts.map(t => (
          <div key={t.id} className={`rounded-full px-4 py-2 text-[12.5px] font-semibold shadow-xl ${t.tone === "ok" ? "bg-emerald-500 text-white" : t.tone === "err" ? "bg-red-500 text-white" : t.tone === "mute" ? "bg-amber-400 text-amber-950" : "bg-white text-lx-navy"}`}>{t.text}</div>
        ))}
      </div>

      <div className="flex h-full flex-col">
        {/* header */}
        <header className="flex shrink-0 items-center gap-3 border-b border-white/10 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15"><Radio className="h-4 w-4 text-emerald-400" /></span>
            <div className="min-w-0">
              <div className="truncate text-[13.5px] font-bold text-white">{room?.title}</div>
              <div className="flex items-center gap-2 text-[11px] text-white/40">
                <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />{admitted.length} in room</span>
                {waiting.length > 0 && <span className="text-amber-300">{waiting.length} waiting</span>}
                {locked && <span className="flex items-center gap-1"><Lock className="h-3 w-3" />locked</span>}
              </div>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {isHost && waiting.length > 0 && (
              <button onClick={() => setPanel("people")} className="flex items-center gap-1.5 rounded-full bg-amber-400 px-3.5 py-1.5 text-[12px] font-bold text-amber-950 shadow-lg shadow-amber-400/20">
                {waiting.length} waiting — review
              </button>
            )}
            <span className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] text-white/50 sm:flex">
              <Copy className="h-3 w-3" />{code}
            </span>
          </div>
        </header>

        {/* body: stage + side panel */}
        <div className="flex min-h-0 flex-1">
          <div className="relative flex min-w-0 flex-1 flex-col">
            {/* presentation / screen-share stage */}
            {presenting ? (
              <div className="flex min-h-0 flex-1 flex-col bg-[#0B0E1A]">
                <div className="flex items-center gap-2 border-b border-white/10 px-4 py-2 text-[12px] text-white/60">
                  <Presentation className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="font-semibold text-white">{presenting.payload?.name}</span>
                  <span className="text-white/35">· presented by the host</span>
                  {isHost && <button onClick={() => send({ t: "present-stop" })} className="ml-auto rounded-lg border border-white/15 px-2.5 py-1 text-[11px] font-semibold text-white/70 hover:bg-white/10">Stop presenting</button>}
                </div>
                <div className="min-h-0 flex-1 p-3">
                  {presenting.kind === "video" ? (
                    <iframe title="presentation" src={presenting.payload?.url} className="h-full w-full rounded-xl border border-white/10 bg-black" allow="autoplay; fullscreen" allowFullScreen />
                  ) : presenting.kind === "pdf" ? (
                    <iframe title="presentation" src={`${presenting.payload?.url}#page=${presenting.state?.page || 1}`} className="h-full w-full rounded-xl border border-white/10 bg-white" />
                  ) : (
                    <iframe title="presentation" src={presenting.payload?.url} className="h-full w-full rounded-xl border border-white/10 bg-white" />
                  )}
                </div>
                {isHost && presenting.kind === "pdf" && (
                  <div className="flex items-center justify-center gap-3 border-t border-white/10 py-2">
                    <button onClick={() => send({ t: "present-sync", state: { page: Math.max(1, (presenting.state?.page || 1) - 1) } })} className="rounded-lg border border-white/15 px-3 py-1 text-[12px] text-white/70 hover:bg-white/10">← Prev page</button>
                    <span className="text-[12px] text-white/50">page {presenting.state?.page || 1}</span>
                    <button onClick={() => send({ t: "present-sync", state: { page: (presenting.state?.page || 1) + 1 } })} className="rounded-lg border border-white/15 px-3 py-1 text-[12px] text-white/70 hover:bg-white/10">Next page →</button>
                  </div>
                )}
              </div>
            ) : (
              /* video grid */
              <div className="min-h-0 flex-1 overflow-y-auto p-3">
                <div className={`grid h-full gap-3 ${tiles.length <= 1 ? "grid-cols-1" : tiles.length <= 4 ? "grid-cols-2" : tiles.length <= 9 ? "grid-cols-3" : "grid-cols-4"}`}>
                  {tiles.map(p => {
                    const peerStream = p.self ? null : peers[p.id]?.stream;
                    const hasVideo = p.self ? (camOn || screenOn) : (peerStream?.getVideoTracks().length ?? 0) > 0;
                    return (
                      <div key={p.id || "self"} className="group relative flex min-h-[140px] items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-[#151A2E]">
                        {p.self && (camOn || screenOn) && <video ref={selfVideo} autoPlay muted playsInline className="h-full w-full object-cover" />}
                        {!p.self && peerStream && <video autoPlay playsInline className="h-full w-full object-cover" ref={el => { if (el && el.srcObject !== peerStream) el.srcObject = peerStream; }} />}
                        {!hasVideo && (
                          <div className="flex flex-col items-center gap-2">
                            <span className="flex h-14 w-14 items-center justify-center rounded-2xl text-lg font-bold text-white" style={{ background: colorFor(p.name) }}>{initials(p.name)}</span>
                          </div>
                        )}
                        <div className="absolute inset-x-2 bottom-2 flex items-center gap-1.5">
                          <span className="max-w-[60%] truncate rounded-full bg-black/50 px-2.5 py-1 text-[11.5px] font-semibold text-white backdrop-blur">{p.name}{p.self ? " (you)" : ""}</span>
                          {p.role === "host" && <span className="flex items-center gap-1 rounded-full bg-amber-400/90 px-2 py-0.5 text-[10px] font-bold text-amber-950"><Crown className="h-3 w-3" />Host</span>}
                          <span className={`ml-auto flex h-6 w-6 items-center justify-center rounded-full ${p.mic ? "bg-white/15 text-white" : "bg-red-500/80 text-white"}`}>
                            {p.mic ? <Mic className="h-3 w-3" /> : <MicOff className="h-3 w-3" />}
                          </span>
                          {p.screen && <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/80 text-white" title="sharing screen"><ScreenShare className="h-3 w-3" /></span>}
                          {p.hand && <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-400/90 text-sm" title="hand raised">✋</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* live activity strips (poll / quiz) — float over the stage bottom */}
            {(poll || quiz) && !panel && (
              <div className="absolute bottom-3 left-1/2 w-[min(560px,92%)] -translate-x-1/2 rounded-2xl border border-white/15 bg-[#151A2E]/95 p-4 shadow-2xl backdrop-blur">
                {poll && (
                  <div>
                    <div className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-emerald-400"><BarChart3 className="h-3.5 w-3.5" />{pollResults?.closed ? "Poll results" : "Live poll"}</div>
                    <p className="mt-1.5 text-[14px] font-semibold text-white">{poll.question}</p>
                    <div className="mt-2.5 space-y-1.5">
                      {poll.options.map((o: string, i: number) => (
                        <button key={i} disabled={voted !== null} onClick={() => { setVoted(i); send({ t: "poll-vote", pollId: poll.id, option: i }); }}
                          className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-[13px] transition-all ${voted === i ? "border-emerald-400/60 bg-emerald-400/10 text-white" : voted === null ? "border-white/15 bg-white/5 text-white/85 hover:border-emerald-400/40" : "border-white/10 bg-white/[0.03] text-white/40"}`}>
                          <span>{o}</span>
                          {pollResults && <span className="text-[12px] font-bold text-emerald-300">{sharePct(i)} · {Math.round(sharePct(i) / Math.max(1, totalVotes) * 100)}%</span>}
                        </button>
                      ))}
                    </div>
                    {pollResults && <p className="mt-2 text-center text-[11.5px] text-white/40">{totalVotes} vote{totalVotes === 1 ? "" : "s"}{pollResults.closed ? " · poll closed" : " · live"}</p>}
                  </div>
                )}
                {quiz && (
                  <div>
                    <div className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-violet-300"><Clock className="h-3.5 w-3.5" />Quiz — {quiz.title}</div>
                    <QuizForm quiz={quiz} onSubmit={answers => { send({ t: "quiz-answer", quizId: quiz.id, answers }); }} />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* side panel */}
          {panel && (
            <aside className="flex w-[340px] shrink-0 flex-col border-l border-white/10 bg-[#10142A]">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                <span className="text-[13px] font-bold text-white">
                  {panel === "chat" ? "In-call messages" : panel === "people" ? `People (${admitted.length + waiting.length})` : panel === "activities" ? "Activities" : "Q&A"}
                </span>
                <button onClick={() => setPanel(null)} className="rounded-lg p-1 text-white/50 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
              </div>
              {panel === "chat" && <ChatPanel messages={messages} me={me} onSend={text => send({ t: "chat", text })} />}
              {panel === "people" && <PeoplePanel admitted={admitted} waiting={waiting} me={me} isHost={isHost}
                onAdmit={id => send({ t: "admit", participantId: id })} onDeny={id => send({ t: "deny", participantId: id })}
                onMute={id => send({ t: "mute", participantId: id })} onMuteAll={() => send({ t: "mute", all: true })}
                onUnmuteReq={id => send({ t: "unmute-request", participantId: id })}
                onRemove={id => send({ t: "remove", participantId: id })}
                onLock={on => send({ t: "lock", on })} locked={locked} />}
              {panel === "activities" && <ActivitiesPanel isHost={isHost} poll={poll} pollResults={pollResults} quizHost={quizHost} quizResults={quizResults}
                onPoll={(question: string, options: string[]) => send({ t: "poll-open", question, options })}
                onPollClose={() => send({ t: "poll-close", pollId: poll?.id })}
                onQuiz={(title: string, duration: number, questions: any[]) => send({ t: "quiz-open", title, duration, questions })}
                onQuizClose={() => send({ t: "quiz-close", quizId: quizHost?.id })}
                onPresent={(kind: string, name: string, url: string) => send({ t: "present", kind, name, url })}
                onStopPresent={() => send({ t: "present-stop" })}
                presenting={presenting} />}
              {panel === "qna" && <QnaPanel items={qna} isHost={isHost} me={me}
                onAsk={text => send({ t: "qna-ask", text })}
                onAnswer={(id, answer) => send({ t: "qna-answer", id, answer })} />}
            </aside>
          )}
        </div>

        {/* controls */}
        <footer className="flex shrink-0 items-center justify-center gap-2 border-t border-white/10 px-4 py-3">
          <CtrlBtn on={micOn} On={Mic} Off={MicOff} label={micOn ? "Mute" : "Unmute"} onClick={enableMic} />
          <CtrlBtn on={camOn} On={Video} Off={VideoOff} label={camOn ? "Turn off camera" : "Turn on camera"} onClick={enableCam} />
          <CtrlBtn on={screenOn} On={ScreenShare} Off={ScreenShareOff} label={screenOn ? "Stop sharing" : "Share screen"} onClick={enableScreen} accent="emerald" />
          <CtrlBtn on={handOn} On={Hand} Off={Hand} label={handOn ? "Lower hand" : "Raise hand"} onClick={toggleHand} activeClass="bg-amber-400 text-amber-950" />
          <div className="mx-2 h-8 w-px bg-white/10" />
          <CtrlBtn on={panel === "chat"} On={MessageSquare} Off={MessageSquare} label="Chat" onClick={() => setPanel(p => p === "chat" ? null : "chat")} />
          <CtrlBtn on={panel === "people"} On={UsersIcon} Off={UsersIcon} label="People" onClick={() => setPanel(p => p === "people" ? null : "people")} badge={waiting.length || undefined} />
          <CtrlBtn on={panel === "activities"} On={LayoutGrid} Off={LayoutGrid} label="Activities" onClick={() => setPanel(p => p === "activities" ? null : "activities")} />
          <CtrlBtn on={panel === "qna"} On={HelpCircle} Off={HelpCircle} label="Q&A" onClick={() => setPanel(p => p === "qna" ? null : "qna")} />
          <div className="mx-2 h-8 w-px bg-white/10" />
          {isHost ? (
            <button onClick={hostEnd} className="flex items-center gap-2 rounded-full bg-red-500 px-5 py-2.5 text-[13px] font-bold text-white shadow-lg shadow-red-500/25 transition-all hover:bg-red-400">
              <PhoneOff className="h-4 w-4" />End for all
            </button>
          ) : (
            <button onClick={leave} className="flex items-center gap-2 rounded-full bg-red-500 px-5 py-2.5 text-[13px] font-bold text-white shadow-lg shadow-red-500/25 transition-all hover:bg-red-400">
              <PhoneOff className="h-4 w-4" />Leave
            </button>
          )}
        </footer>
      </div>
    </Shell>
  );
}

/* ---------- small building blocks ---------- */
function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 overflow-hidden bg-[#0A0D1C]">
      <div className="absolute right-4 top-4 z-30 select-none text-right">
        <div className="text-[15px] font-black tracking-tight text-white">learn<span className="text-emerald-400">X</span></div>
        <div className="text-[9.5px] font-semibold uppercase tracking-widest text-white/30">Live classroom</div>
      </div>
      {children}
    </div>
  );
}

function CtrlBtn({ on, On, Off, label, onClick, activeClass, accent, badge }: any) {
  return (
    <button onClick={onClick} title={label} aria-label={label}
      className={`relative flex h-11 w-11 items-center justify-center rounded-full transition-all ${on
        ? (activeClass || (accent === "emerald" ? "bg-emerald-500 text-white" : "bg-white text-lx-navy"))
        : "bg-white/10 text-white/80 hover:bg-white/20 hover:text-white"}`}>
      {on ? <On className="h-[18px] w-[18px]" /> : <Off className="h-[18px] w-[18px]" />}
      {!!badge && <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[9.5px] font-black text-amber-950">{badge}</span>}
    </button>
  );
}

function QuizForm({ quiz, onSubmit }: { quiz: any; onSubmit: (answers: number[]) => void }) {
  const [answers, setAnswers] = React.useState<number[]>([]);
  const [left, setLeft] = React.useState(Math.max(0, quiz.endsAt - Date.now()));
  React.useEffect(() => {
    setAnswers(new Array(quiz.questions.length).fill(-1));
    const t = setInterval(() => setLeft(Math.max(0, quiz.endsAt - Date.now())), 500);
    return () => clearInterval(t);
  }, [quiz.id]);
  const done = answers.every(a => a >= 0);
  const secs = Math.ceil(left / 1000);
  return (
    <div className="mt-2 max-h-[38vh] space-y-3 overflow-y-auto pr-1">
      <div className={`flex items-center gap-2 text-[12px] font-bold ${secs <= 15 ? "text-red-400" : "text-white/60"}`}>
        <Clock className="h-3.5 w-3.5" />{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")} left
      </div>
      {quiz.questions.map((q: any, qi: number) => (
        <div key={qi} className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
          <p className="text-[13px] font-semibold text-white">{qi + 1}. {q.q}</p>
          <div className="mt-2 space-y-1">
            {q.options.map((o: string, oi: number) => (
              <button key={oi} onClick={() => setAnswers(a => a.map((x, i) => i === qi ? oi : x))}
                className={`flex w-full items-center gap-2 rounded-lg border px-3 py-1.5 text-left text-[12.5px] ${answers[qi] === oi ? "border-violet-400/60 bg-violet-400/15 text-white" : "border-white/10 text-white/70 hover:border-white/25"}`}>
                <span className={`flex h-4 w-4 items-center justify-center rounded-full border ${answers[qi] === oi ? "border-violet-300 bg-violet-400 text-[9px] font-black text-white" : "border-white/25"}`}>{answers[qi] === oi ? "✓" : ""}</span>{o}
              </button>
            ))}
          </div>
        </div>
      ))}
      <button disabled={!done} onClick={() => onSubmit(answers)}
        className="w-full rounded-xl bg-violet-500 py-2.5 text-[13px] font-bold text-white transition-all hover:bg-violet-400 disabled:opacity-40">Submit answers</button>
    </div>
  );
}

function ChatPanel({ messages, me, onSend }: { messages: any[]; me: any; onSend: (t: string) => void }) {
  const [text, setText] = React.useState("");
  const end = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [messages.length]);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="lx-scroll flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
        {messages.length === 0 && <p className="pt-8 text-center text-[12px] text-white/35">Messages sent here are visible to everyone in the class.</p>}
        {messages.map((m, i) => (
          <div key={i} className={`${m.role === "host" ? "rounded-2xl border border-amber-300/20 bg-amber-300/10 px-3.5 py-2.5" : m.kind === "system" ? "text-center text-[11px] text-white/35" : "rounded-2xl bg-white/[0.06] px-3.5 py-2.5"}`}>
            {m.kind !== "system" && <div className="flex items-center gap-1.5 text-[11px] font-bold text-white/45">{m.name}{m.role === "host" && <span className="rounded-full bg-amber-400/90 px-1.5 py-px text-[9px] font-black text-amber-950">HOST</span>}</div>}
            <div className={`text-[13px] leading-snug ${m.kind === "system" ? "" : "text-white/90"}`}>{m.text}</div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form className="flex items-center gap-2 border-t border-white/10 p-3" onSubmit={e => { e.preventDefault(); if (text.trim()) { onSend(text.trim()); setText(""); } }}>
        <input value={text} onChange={e => setText(e.target.value)} placeholder="Send a message…"
          className="w-full rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-[13px] text-white placeholder:text-white/30 focus:border-emerald-400/50 focus:outline-none" />
        <button type="submit" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white hover:bg-emerald-400"><Send className="h-4 w-4" /></button>
      </form>
    </div>
  );
}

function PeoplePanel({ admitted, waiting, me, isHost, onAdmit, onDeny, onMute, onMuteAll, onUnmuteReq, onRemove, onLock, locked }: any) {
  return (
    <div className="lx-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
      {isHost && waiting.length > 0 && (
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-amber-300"><Clock className="h-3.5 w-3.5" />Waiting to join ({waiting.length})</div>
          <div className="mt-2 space-y-2">
            {waiting.map((p: any) => (
              <div key={p.id} className="flex items-center gap-2.5 rounded-xl border border-amber-300/25 bg-amber-300/10 p-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white" style={{ background: colorFor(p.name) }}>{initials(p.name)}</span>
                <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-white">{p.name}</span>
                <button onClick={() => onAdmit(p.id)} className="rounded-lg bg-emerald-500 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-400">Admit</button>
                <button onClick={() => onDeny(p.id)} className="rounded-lg border border-red-300/30 px-2.5 py-1.5 text-[11px] font-bold text-red-300 hover:bg-red-400/10">Deny</button>
              </div>
            ))}
          </div>
        </div>
      )}
      <div>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-white/40">In the class ({admitted.length})</div>
          {isHost && <div className="flex gap-1.5">
            <button onClick={onMuteAll} className="rounded-md border border-white/15 px-2 py-1 text-[10.5px] font-semibold text-white/60 hover:bg-white/10">Mute all</button>
            <button onClick={() => onLock(!locked)} className="flex items-center gap-1 rounded-md border border-white/15 px-2 py-1 text-[10.5px] font-semibold text-white/60 hover:bg-white/10">{locked ? <><Unlock className="h-3 w-3" />Unlock</> : <><Lock className="h-3 w-3" />Lock</>}</button>
          </div>}
        </div>
        <div className="mt-2 space-y-1.5">
          {admitted.map((p: any) => (
            <div key={p.id} className={`group flex items-center gap-2.5 rounded-xl px-2.5 py-2 ${p.id === me?.id ? "bg-white/[0.07]" : "hover:bg-white/[0.04]"}`}>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white" style={{ background: colorFor(p.name) }}>{initials(p.name)}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold text-white">{p.name}{p.id === me?.id ? " (you)" : ""}</div>
                <div className="flex items-center gap-1.5 text-[10.5px] text-white/40">
                  {p.role === "host" ? <span className="flex items-center gap-1 text-amber-300"><Crown className="h-3 w-3" />Host</span> : p.role === "student" ? "Student" : "Guest"}
                  {p.hand && <span title="hand raised">✋</span>}
                </div>
              </div>
              <span className={`flex h-7 w-7 items-center justify-center rounded-full ${p.mic ? "text-white/70" : "bg-red-500/70 text-white"}`}>{p.mic ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}</span>
              {isHost && p.id !== me?.id && (
                <div className="hidden gap-1 group-hover:flex">
                  <button title={p.mic ? "Mute" : "Invite to unmute"} onClick={() => p.mic ? onMute(p.id) : onUnmuteReq(p.id)} className="rounded-md border border-white/15 p-1.5 text-white/60 hover:bg-white/10">{p.mic ? <MicOff className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}</button>
                  <button title="Remove from class" onClick={() => onRemove(p.id)} className="rounded-md border border-red-300/30 p-1.5 text-red-300 hover:bg-red-400/10"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      {!isHost && waiting.length > 0 && <p className="text-[11.5px] text-white/35">{waiting.length} participant{waiting.length === 1 ? "" : "s"} waiting for the host.</p>}
    </div>
  );
}

function ActivitiesPanel({ isHost, poll, pollResults, quizHost, quizResults, onPoll, onPollClose, onQuiz, onQuizClose, onPresent, onStopPresent, presenting }: any) {
  const [tab, setTab] = React.useState<"poll" | "quiz" | "present">(quizResults ? "quiz" : "poll");
  // when NEW results land while the panel is open, surface them: switch to the
  // matching tab automatically. The refs make this a change-detector — a stale
  // poll result must not steal the tab from a fresh quiz leaderboard on mount
  // (the initial useState above already picks the right tab at mount time).
  const seenQuiz = React.useRef(quizResults);
  const seenPoll = React.useRef(pollResults);
  React.useEffect(() => {
    if (quizResults && quizResults !== seenQuiz.current) setTab("quiz");
    seenQuiz.current = quizResults;
  }, [quizResults]);
  React.useEffect(() => {
    if (pollResults && !isHost && pollResults !== seenPoll.current) setTab("poll");
    seenPoll.current = pollResults;
  }, [pollResults]);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex gap-1.5 px-4 pt-3">
        {([["poll", "Poll"], ["quiz", "Quiz"], ["present", "Present"]] as const).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k as any)} className={`rounded-full px-3 py-1.5 text-[12px] font-semibold ${tab === k ? "bg-white text-lx-navy" : "bg-white/10 text-white/60 hover:bg-white/20"}`}>{label}</button>
        ))}
      </div>
      <div className="lx-scroll min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {tab === "poll" && (isHost ? (
          <PollCreator disabled={!!poll} onPoll={onPoll} open={poll} results={pollResults} onClose={onPollClose} />
        ) : (
          <div className="space-y-3">
            {!poll && !pollResults && <p className="pt-6 text-center text-[12px] text-white/35">No poll is running. When the host launches one it appears here (and on the stage).</p>}
            {poll && <p className="text-[12.5px] text-white/60">A poll is open — answer on the stage panel.</p>}
            {pollResults && (
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">Results</div>
                <div className="mt-2 space-y-1.5">
                  {poll.options?.map((o: string, i: number) => {
                    const c = pollResults.counts?.find((x: any) => x.o === i)?.c || 0;
                    const pct = pollResults.counts?.length ? Math.round(c / Math.max(1, pollResults.counts.reduce((s: number, x: any) => s + x.c, 0)) * 100) : 0;
                    return (
                      <div key={i}>
                        <div className="flex justify-between text-[12px] text-white/70"><span>{o}</span><span className="font-bold text-white">{c} · {pct}%</span></div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${pct}%` }} /></div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ))}
        {tab === "quiz" && (isHost ? (
          <QuizCreator running={quizHost} results={quizResults} onQuiz={onQuiz} onClose={onQuizClose} />
        ) : (
          <div className="space-y-3">
            {!quizHost && !quizResults && <p className="pt-6 text-center text-[12px] text-white/35">No quiz is running. When the host starts one it appears here (and on the stage).</p>}
            {quizResults && (
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-violet-300">Quiz results — {quizResults.title}</div>
                <div className="mt-2 space-y-1.5">
                  {(quizResults.leaderboard || []).map((l: any, i: number) => (
                    <div key={i} className="flex items-center justify-between rounded-xl bg-white/[0.06] px-3 py-2 text-[13px]">
                      <span className="font-semibold text-white"><span className="mr-2 text-white/40">#{i + 1}</span>{l.name}</span>
                      <span className="font-bold text-violet-300">{l.score}/{quizResults.total}</span>
                    </div>
                  ))}
                  {!quizResults.leaderboard?.length && <p className="text-[12px] text-white/35">No submissions.</p>}
                </div>
              </div>
            )}
          </div>
        ))}
        {tab === "present" && (isHost ? (
          <PresentCreator presenting={presenting} onPresent={onPresent} onStopPresent={onStopPresent} />
        ) : (
          <p className="pt-6 text-center text-[12px] text-white/35">{presenting ? "The host is presenting — watch the stage." : "The host is not presenting right now."}</p>
        ))}
      </div>
    </div>
  );
}
// present-stop helper used above (kept tiny to avoid prop drilling)
function PresentCreator({ presenting, onPresent, onStopPresent }: any) {
  const [name, setName] = React.useState("");
  const [url, setUrl] = React.useState("");
  const kind = /youtube|vimeo|\.mp4|\.webm/i.test(url) ? "video" : /\.pdf(\?|$)/i.test(url) ? "pdf" : /docs\.google|slides|\.pptx?/i.test(url) ? "slides" : "link";
  return (
    <div className="space-y-3">
      {presenting && (
        <div className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-3.5 py-2.5 text-[12.5px] text-emerald-200">
          Presenting <b>{presenting.payload?.name}</b> — participants see it on the stage.
        </div>
      )}
      <div className="text-[11px] font-bold uppercase tracking-wider text-white/40">Present to the class</div>
      <input value={name} onChange={e => setName(e.target.value)} placeholder="Title (e.g. Algebra worksheet)" className="w-full rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-[13px] text-white placeholder:text-white/30 focus:border-emerald-400/50 focus:outline-none" />
      <input value={url} onChange={e => setUrl(e.target.value)} placeholder="Link (PDF, slides, video…)" className="w-full rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-[13px] text-white placeholder:text-white/30 focus:border-emerald-400/50 focus:outline-none" />
      {url && <p className="text-[11px] text-white/35">Detected: <b className="text-white/60">{kind}</b>{kind === "pdf" ? " — participants can follow page-by-page." : ""}</p>}
      <button disabled={!name.trim() || !url.trim()} onClick={() => onPresent(kind, name.trim(), url.trim())}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2.5 text-[13px] font-bold text-white hover:bg-emerald-400 disabled:opacity-40"><Presentation className="h-4 w-4" />{presenting ? "Switch presentation" : "Start presenting"}</button>
      {presenting && <button onClick={onStopPresent} className="w-full rounded-xl border border-white/20 py-2.5 text-[12.5px] font-bold text-white/70 hover:bg-white/10">Stop presenting</button>}
      <p className="text-[11px] leading-snug text-white/35">Tip: use “Share screen” in the control bar to present anything on your desktop — slides, whiteboards or a browser tab.</p>
    </div>
  );
}

function PollCreator({ disabled, onPoll, open, results, onClose }: any) {
  const [question, setQuestion] = React.useState("");
  const [options, setOptions] = React.useState(["", ""]);
  return (
    <div className="space-y-3">
      {open ? (
        <div className="space-y-3">
          <div className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-3.5 py-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">Poll running</div>
            <p className="mt-0.5 text-[13.5px] font-semibold text-white">{open.question}</p>
            {results && <div className="mt-2 space-y-1">
              {open.options.map((o: string, i: number) => {
                const c = results.counts?.find((x: any) => x.o === i)?.c || 0;
                const tot = results.counts?.reduce((s: number, x: any) => s + x.c, 0) || 0;
                const pct = Math.round(c / Math.max(1, tot) * 100);
                return (
                  <div key={i}>
                    <div className="flex justify-between text-[12px] text-white/70"><span>{o}</span><span className="font-bold text-white">{c} · {pct}%</span></div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${pct}%` }} /></div>
                  </div>
                );
              })}
            </div>}
            <button onClick={onClose} className="mt-2.5 w-full rounded-lg border border-white/20 py-2 text-[12px] font-bold text-white/80 hover:bg-white/10">Close poll &amp; share results</button>
          </div>
          <p className="text-[11.5px] text-white/35">Participants answer on the stage. Results update live here.</p>
        </div>
      ) : (
        <>
          <div className="text-[11px] font-bold uppercase tracking-wider text-white/40">Launch a poll</div>
          <input value={question} onChange={e => setQuestion(e.target.value)} placeholder="Question (e.g. Which topic needs more revision?)"
            className="w-full rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-[13px] text-white placeholder:text-white/30 focus:border-emerald-400/50 focus:outline-none" />
          {options.map((o, i) => (
            <input key={i} value={o} onChange={e => setOptions(os => os.map((x, xi) => xi === i ? e.target.value : x))}
              placeholder={`Option ${i + 1}`}
              className="w-full rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-[13px] text-white placeholder:text-white/30 focus:border-emerald-400/50 focus:outline-none" />
          ))}
          {options.length < 6 && <button onClick={() => setOptions(os => [...os, ""])} className="flex items-center gap-1 text-[12px] font-semibold text-emerald-300 hover:underline"><Plus className="h-3.5 w-3.5" />Add option</button>}
          <button disabled={disabled || !question.trim() || options.filter(o => o.trim()).length < 2}
            onClick={() => { onPoll(question.trim(), options.filter(o => o.trim())); setQuestion(""); setOptions(["", ""]); }}
            className="w-full rounded-xl bg-emerald-500 py-2.5 text-[13px] font-bold text-white hover:bg-emerald-400 disabled:opacity-40">Launch poll</button>
        </>
      )}
    </div>
  );
}

function QuizCreator({ running, results, onQuiz, onClose }: any) {
  const [title, setTitle] = React.useState("");
  const [duration, setDuration] = React.useState(120);
  const [qs, setQs] = React.useState<any[]>([{ q: "", options: ["", ""], answer: 0, marks: 1 }]);
  return (
    <div className="space-y-3">
      {running ? (
        <div className="space-y-3">
          <div className="rounded-xl border border-violet-400/30 bg-violet-400/10 px-3.5 py-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-violet-300">Quiz running</div>
            <p className="mt-0.5 text-[13.5px] font-semibold text-white">{running.title}</p>
            <p className="mt-1 text-[12px] text-white/60">{running.submitted ?? 0} submission{(running.submitted ?? 0) === 1 ? "" : "s"} so far · {Math.round((running.endsAt - Date.now()) / 1000)}s left</p>
            <button onClick={onClose} className="mt-2.5 w-full rounded-lg border border-white/20 py-2 text-[12px] font-bold text-white/80 hover:bg-white/10">Close quiz &amp; show leaderboard</button>
          </div>
          <p className="text-[11.5px] text-white/35">Participants answer on the stage. The leaderboard is shared with everyone when you close the quiz.</p>
        </div>
      ) : (
        <>
          <div className="text-[11px] font-bold uppercase tracking-wider text-white/40">Launch a timed quiz</div>
          <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Quiz title (e.g. Quick check — fractions)" className="w-full rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-[13px] text-white placeholder:text-white/30 focus:border-violet-400/50 focus:outline-none" />
          <label className="flex items-center gap-3 text-[12.5px] text-white/60">Time limit
            <input type="number" min={30} max={3600} step={30} value={duration} onChange={e => setDuration(Number(e.target.value))} className="w-24 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-[13px] text-white focus:outline-none" /> seconds
          </label>
          {qs.map((q, qi) => (
            <div key={qi} className="space-y-2 rounded-xl border border-white/10 bg-white/[0.04] p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-white/45">Q{qi + 1}</span>
                {qs.length > 1 && <button onClick={() => setQs(x => x.filter((_, i) => i !== qi))} className="text-white/35 hover:text-red-300"><Trash2 className="h-3.5 w-3.5" /></button>}
              </div>
              <input value={q.q} onChange={e => setQs(x => x.map((y, i) => i === qi ? { ...y, q: e.target.value } : y))} placeholder="Question"
                className="w-full rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-[13px] text-white placeholder:text-white/30 focus:outline-none" />
              {q.options.map((o: string, oi: number) => (
                <div key={oi} className="flex items-center gap-2">
                  <button title="Mark the correct answer" onClick={() => setQs(x => x.map((y, i) => i === qi ? { ...y, answer: oi } : y))}
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-black ${q.answer === oi ? "border-emerald-400 bg-emerald-400 text-white" : "border-white/25 text-transparent"}`}>✓</button>
                  <input value={o} onChange={e => setQs(x => x.map((y, i) => i === qi ? { ...y, options: y.options.map((z: string, zi: number) => zi === oi ? e.target.value : z) } : y))}
                    placeholder={`Option ${oi + 1}`}
                    className="w-full rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-[12.5px] text-white placeholder:text-white/30 focus:outline-none" />
                </div>
              ))}
              {q.options.length < 5 && <button onClick={() => setQs(x => x.map((y, i) => i === qi ? { ...y, options: [...y.options, ""] } : y))} className="text-[11.5px] font-semibold text-violet-300 hover:underline">+ option</button>}
            </div>
          ))}
          <button onClick={() => setQs(x => [...x, { q: "", options: ["", ""], answer: 0, marks: 1 }])} className="flex items-center gap-1 text-[12px] font-semibold text-violet-300 hover:underline"><Plus className="h-3.5 w-3.5" />Add question</button>
          <button disabled={!title.trim() || !qs.every(q => q.q.trim() && q.options.filter((o: string) => o.trim()).length >= 2)}
            onClick={() => { onQuiz(title.trim(), duration, qs.map(q => ({ ...q, options: q.options.filter((o: string) => o.trim()) }))); setTitle(""); setQs([{ q: "", options: ["", ""], answer: 0, marks: 1 }]); }}
            className="w-full rounded-xl bg-violet-500 py-2.5 text-[13px] font-bold text-white hover:bg-violet-400 disabled:opacity-40">Start quiz for everyone</button>
        </>
      )}
    </div>
  );
}

function QnaPanel({ items, isHost, me, onAsk, onAnswer }: any) {
  const [text, setText] = React.useState("");
  const [answering, setAnswering] = React.useState<number | null>(null);
  const [answer, setAnswer] = React.useState("");
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="lx-scroll min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3">
        {items.length === 0 && <p className="pt-6 text-center text-[12px] text-white/35">Ask a question — the host can answer it for everyone.</p>}
        {items.map((q: any) => (
          <div key={q.id} className={`rounded-2xl px-3.5 py-3 ${q.answered ? "bg-emerald-400/10 border border-emerald-400/20" : "bg-white/[0.06]"}`}>
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-white/45"><span className="flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-black text-white" style={{ background: colorFor(q.author_name) }}>{initials(q.author_name)}</span>{q.author_name}</div>
            <p className="mt-1 text-[13px] font-semibold text-white">{q.question}</p>
            {q.answered ? (
              <div className="mt-2 rounded-xl bg-emerald-400/10 px-3 py-2 text-[12.5px] text-emerald-100">✓ {q.answer}<span className="ml-1 text-[10.5px] text-emerald-300/60">— {q.answered_by}</span></div>
            ) : isHost ? (
              answering === q.id ? (
                <div className="mt-2 space-y-1.5">
                  <input autoFocus value={answer} onChange={e => setAnswer(e.target.value)} placeholder="Your answer…"
                    className="w-full rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-[12.5px] text-white placeholder:text-white/30 focus:outline-none" />
                  <div className="flex gap-1.5">
                    <button onClick={() => { if (answer.trim()) { onAnswer(q.id, answer.trim()); setAnswering(null); setAnswer(""); } }} className="rounded-lg bg-emerald-500 px-3 py-1.5 text-[11.5px] font-bold text-white">Answer for all</button>
                    <button onClick={() => { setAnswering(null); setAnswer(""); }} className="rounded-lg border border-white/15 px-3 py-1.5 text-[11.5px] text-white/60">Cancel</button>
                  </div>
                </div>
              ) : (
                <button onClick={() => setAnswering(q.id)} className="mt-1.5 text-[11.5px] font-bold text-emerald-300 hover:underline">Answer →</button>
              )
            ) : <div className="mt-1 text-[11px] text-white/30">Waiting for the host…</div>}
          </div>
        ))}
      </div>
      <form className="flex items-center gap-2 border-t border-white/10 p-3" onSubmit={e => { e.preventDefault(); if (text.trim()) { onAsk(text.trim()); setText(""); } }}>
        <input value={text} onChange={e => setText(e.target.value)} placeholder="Ask a question…"
          className="w-full rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-[13px] text-white placeholder:text-white/30 focus:border-emerald-400/50 focus:outline-none" />
        <button type="submit" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white hover:bg-emerald-400"><Send className="h-4 w-4" /></button>
      </form>
    </div>
  );
}
