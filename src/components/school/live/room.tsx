"use client";
/* Live digital classroom (Meet/Teams-style) — standalone room, works for the host
   and for anyone with the link (students join by name, no login needed).

   Flow: pre-join (camera preview + name) → waiting room (guests) → room.
   Room: video grid (WebRTC mesh — offers/answers/ICE relayed through /api/live/signal,
   room events over SSE), bottom control bar (mic · camera · screen share · raise hand ·
   chat · participants · polls · quiz · leave), host bar (admit/deny, mute/unmute anyone,
   camera off, remove, mute all, end room). The host is the person who created the link —
   full control; everyone else is a participant. */

import * as React from "react";
import {
  Mic, MicOff, Video, VideoOff, MonitorUp, Hand, MessageSquare, Users, BarChart3,
  HelpCircle, PhoneOff, Send, X, Check, Copy, ShieldCheck, Clock, LogOut, ArrowLeft, Loader2,
} from "lucide-react";

type Phase = "loading" | "prejoin" | "waiting" | "room" | "denied" | "removed" | "ended" | "notfound";
type Participant = {
  pid: string; name: string; role: string; state: string;
  muted: boolean; cam_on: boolean; hand_raised: boolean; sharing: boolean;
};
type PollState = { id: number; question: string; options: string[]; state: string; votes: Record<string, number>; my_vote?: number | null };
type QuizState = { id: number; title: string; state: string; current_q: number; questions: { q: string; options: string[]; seconds: number }[] };

const ICE: RTCConfiguration = { iceServers: [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }] };

async function jpost(path: string, body: any, auth = true) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (auth) {
    const t = typeof window !== "undefined" ? localStorage.getItem("learnx_token") : null;
    if (t) headers["Authorization"] = `Bearer ${t}`;
  }
  const res = await fetch(path.startsWith("/api") ? path : `/api${path}`, { method: "POST", headers, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
async function jget(path: string, auth = true) {
  const headers: Record<string, string> = {};
  if (auth) {
    const t = typeof window !== "undefined" ? localStorage.getItem("learnx_token") : null;
    if (t) headers["Authorization"] = `Bearer ${t}`;
  }
  const res = await fetch(path.startsWith("/api") ? path : `/api${path}`, { headers, cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function initials(name: string) {
  return name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase() || "?";
}
function hue(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
  return h;
}

/* ------------------------------- video tile ------------------------------- */
function Tile({ p, stream, isSelf, big }: { p: Participant; stream: MediaStream | null; isSelf: boolean; big?: boolean }) {
  const ref = React.useRef<HTMLVideoElement>(null);
  React.useEffect(() => {
    if (ref.current && stream) {
      ref.current.srcObject = stream;
      if (isSelf) ref.current.style.transform = "scaleX(-1)";
    }
  }, [stream, isSelf]);
  const showVideo = stream && (isSelf || p.cam_on) && (p.cam_on || isSelf);
  return (
    <div className={`relative overflow-hidden rounded-2xl bg-slate-800 ring-1 ring-white/10 ${big ? "" : ""}`}
      style={{ minHeight: big ? undefined : 180 }}>
      {showVideo ? (
        <video ref={ref} autoPlay playsInline muted={isSelf} className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full min-h-[180px] w-full flex-col items-center justify-center gap-3 bg-gradient-to-br from-slate-800 to-slate-900">
          <span className="flex items-center justify-center rounded-full text-lg font-bold text-white shadow-lg"
            style={{ width: big ? 84 : 64, height: big ? 84 : 64, background: `linear-gradient(135deg, hsl(${hue(p.name)} 55% 45%), hsl(${(hue(p.name) + 40) % 360} 55% 35%))` }}>
            {initials(p.name)}
          </span>
          <span className="text-[12px] font-medium text-slate-300">{p.name}</span>
        </div>
      )}
      <div className="absolute inset-x-2 bottom-2 flex items-center gap-1.5">
        <span className="max-w-[70%] truncate rounded-lg bg-slate-900/70 px-2 py-1 text-[11px] font-semibold text-white backdrop-blur">
          {p.name}{isSelf ? " (you)" : ""}{p.role === "host" ? " · host" : ""}
        </span>
        {p.muted && <span className="rounded-lg bg-red-500/90 p-1 text-white" title="Muted"><MicOff className="h-3 w-3" /></span>}
        {p.hand_raised && <span className="rounded-lg bg-amber-400/90 p-1 text-slate-900" title="Hand raised"><Hand className="h-3 w-3" /></span>}
        {p.sharing && <span className="rounded-lg bg-sky-500/90 p-1 text-white" title="Sharing screen"><MonitorUp className="h-3 w-3" /></span>}
      </div>
    </div>
  );
}

/* ------------------------------- circular control ------------------------------- */
function Ctrl({ on, onClick, title, children, danger, active }: { on?: boolean; onClick: () => void; title: string; children: React.ReactNode; danger?: boolean; active?: boolean }) {
  return (
    <button onClick={onClick} title={title} aria-label={title}
      className={`flex h-11 w-11 items-center justify-center rounded-full transition-all ${danger
        ? "bg-red-500 text-white hover:bg-red-600"
        : on
          ? "bg-white text-slate-900 hover:bg-slate-200"
          : active
            ? "bg-indigo-500 text-white hover:bg-indigo-600"
            : "bg-slate-700/80 text-white hover:bg-slate-600"}`}>
      {children}
    </button>
  );
}

/* ------------------------------- main room ------------------------------- */
export default function LiveRoom({ code }: { code: string }) {
  const [phase, setPhase] = React.useState<Phase>("loading");
  const [info, setInfo] = React.useState<any>(null);
  const [name, setName] = React.useState("");
  const [pid, setPid] = React.useState<string>("");
  const [isHost, setIsHost] = React.useState(false);
  const [parts, setParts] = React.useState<Participant[]>([]);
  const [me, setMe] = React.useState<{ muted: boolean; cam_on: boolean; hand: boolean; sharing: boolean }>({ muted: false, cam_on: true, hand: false, sharing: false });
  const [msgs, setMsgs] = React.useState<{ pid: string; name: string; message: string; at: string }[]>([]);
  const [poll, setPoll] = React.useState<PollState | null>(null);
  const [quiz, setQuiz] = React.useState<QuizState | null>(null);
  const [quizQ, setQuizQ] = React.useState(0);
  const [quizFeedback, setQuizFeedback] = React.useState<Record<number, boolean>>({});
  const [quizChoice, setQuizChoice] = React.useState<Record<number, number>>({});
  const [panel, setPanel] = React.useState<"none" | "chat" | "people" | "poll">("none");
  const [chatText, setChatText] = React.useState("");
  const [copied, setCopied] = React.useState(false);
  const [toast, setToast] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0); // quiz countdown ticker
  const [quizDeadline, setQuizDeadline] = React.useState<number | null>(null);
  const [pollDraft, setPollDraft] = React.useState<{ question: string; options: string[] }>({ question: "", options: ["", ""] });
  const [quizDraft, setQuizDraft] = React.useState<{ title: string; questions: { q: string; options: string[]; answer: number; seconds: number }[] }>(
    { title: "", questions: [{ q: "", options: ["", ""], answer: 0, seconds: 30 }] }
  );

  const localStream = React.useRef<MediaStream | null>(null);
  const screenStream = React.useRef<MediaStream | null>(null);
  const peers = React.useRef<Map<string, { pc: RTCPeerConnection; stream: MediaStream | null }>>(new Map());
  // Trickle-ICE candidates can arrive (via SSE) before the remote description is set —
  // classic race that silently drops candidates and leaves ICE stuck in "checking".
  // Queue them per-peer and flush right after setRemoteDescription.
  const pendingIce = React.useRef<Map<string, any[]>>(new Map());
  const [remote, setRemote] = React.useState<Record<string, MediaStream>>({});
  const pidRef = React.useRef("");
  const esRef = React.useRef<EventSource | null>(null);
  const chatEnd = React.useRef<HTMLDivElement>(null);
  const admittedRef = React.useRef(false);

  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3200); };

  /* ---------- load public room info ---------- */
  React.useEffect(() => {
    jget(`/api/live/${code}`, true).then((d) => {
      setInfo(d);
      setIsHost(!!d.is_host);
      const saved = typeof window !== "undefined" ? localStorage.getItem("learnx_name") : null;
      if (d.is_host) setName(String(d.klass?.host_name || ""));
      else if (saved) setName(saved);
      setPhase("prejoin");
    }).catch((e) => {
      if (String(e.message).includes("not valid")) setPhase("notfound");
      else { flash(e.message); setPhase("prejoin"); }
    });
  }, [code]);

  /* ---------- toasts for targeted host commands ---------- */
  const applyForce = (type: string, data: any) => {
    if (type === "force-mute") {
      localStream.current?.getAudioTracks().forEach(t => { t.enabled = false; });
      setMe(m => ({ ...m, muted: true }));
      flash("The host muted your microphone");
    } else if (type === "request-unmute") {
      flash("The host asks you to unmute — tap the mic button to speak");
    } else if (type === "force-cam-off") {
      localStream.current?.getVideoTracks().forEach(t => { t.enabled = false; });
      setMe(m => ({ ...m, cam_on: false }));
      flash("The host turned your camera off");
    } else if (type === "request-cam-on") {
      flash("The host asks you to turn your camera on");
    } else if (type === "force-stop-share") {
      stopShare(true);
      flash("The host stopped your screen share");
    }
  };

  /* ---------- WebRTC mesh ---------- */
  const ensurePc = (target: string) => {
    let entry = peers.current.get(target);
    if (entry) return entry.pc;
    const pc = new RTCPeerConnection(ICE);
    entry = { pc, stream: null };
    peers.current.set(target, entry);
    // diagnostics (harmless in prod): exposes live PC state for support/QA
    try {
      (window as any).__livePeers = (window as any).__livePeers || {};
      (window as any).__livePeers[target] = pc;
    } catch { }
    localStream.current?.getTracks().forEach(t => pc.addTrack(t, localStream.current!));
    pc.onicecandidate = (e) => {
      if (e.candidate) jpost(`/api/live/${code}/signal`, { pid: pidRef.current, to: target, data: { kind: "ice", cand: e.candidate } }, false).catch(() => { });
    };
    pc.ontrack = (e) => {
      const st = e.streams[0] || new MediaStream([e.track]);
      setRemote(r => ({ ...r, [target]: st }));
    };
    pc.onconnectionstatechange = () => {
      if (["failed", "closed"].includes(pc.connectionState)) {
        peers.current.delete(target);
        setRemote(r => { const c = { ...r }; delete c[target]; return c; });
      }
    };
    return pc;
  };

  const callPeer = async (target: string) => {
    try {
      const pc = ensurePc(target);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await jpost(`/api/live/${code}/signal`, { pid: pidRef.current, to: target, data: { kind: "offer", sdp: pc.localDescription } }, false);
    } catch { /* peer may have left */ }
  };

  const flushIce = async (target: string) => {
    const pc = peers.current.get(target)?.pc;
    const q = pendingIce.current.get(target);
    if (!pc || !q || !pc.remoteDescription) return;
    pendingIce.current.set(target, []);
    for (const cand of q) {
      try { await pc.addIceCandidate(new RTCIceCandidate(cand)); } catch { /* stale candidate */ }
    }
  };

  const onSignal = async (data: any) => {
    const from: string = data.from;
    if (from === pidRef.current) return;
    try {
      if (data.data?.kind === "offer") {
        const pc = ensurePc(from);
        await pc.setRemoteDescription(new RTCSessionDescription(data.data.sdp));
        await flushIce(from);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await jpost(`/api/live/${code}/signal`, { pid: pidRef.current, to: from, data: { kind: "answer", sdp: pc.localDescription } }, false);
      } else if (data.data?.kind === "answer") {
        const pc = peers.current.get(from)?.pc;
        if (pc && pc.signalingState !== "stable") {
          await pc.setRemoteDescription(new RTCSessionDescription(data.data.sdp));
          await flushIce(from);
        }
      } else if (data.data?.kind === "ice") {
        const pc = peers.current.get(from)?.pc;
        if (pc && pc.remoteDescription) {
          try { await pc.addIceCandidate(new RTCIceCandidate(data.data.cand)); } catch { }
        } else {
          const q = pendingIce.current.get(from) || [];
          q.push(data.data.cand);
          pendingIce.current.set(from, q);
        }
      }
    } catch { /* transient renegotiation races are fine */ }
  };

  const meshWith = (list: Participant[]) => {
    // The newcomer calls everyone already admitted; existing members wait for offers.
    if (!admittedRef.current) return;
    for (const p of list) {
      if (p.pid === pidRef.current || p.state !== "admitted") continue;
      if (!peers.current.has(p.pid)) callPeer(p.pid);
    }
  };

  /* ---------- SSE ---------- */
  const openStream = (myPid: string) => {
    esRef.current?.close();
    const es = new EventSource(`/api/live/${code}/sse?pid=${myPid}`);
    esRef.current = es;
    es.addEventListener("hello", (e: any) => {
      const d = JSON.parse(e.data);
      setParts(d.room?.participants || []);
      setPoll(d.room?.poll ? { ...d.room.poll, my_vote: null } : null);
      setQuiz(d.room?.quiz || null);
      setQuizQ(d.room?.quiz?.current_q || 0);
      jget(`/api/live/${code}/chat`, false).then(c => setMsgs(c.messages || [])).catch(() => { });
    });
    const upsert = (p: Participant) => setParts(list => {
      const i = list.findIndex(x => x.pid === p.pid);
      if (i >= 0) { const c = [...list]; c[i] = { ...c[i], ...p }; return c; }
      return [...list, p];
    });
    es.addEventListener("peer-joined", (e: any) => { const p = JSON.parse(e.data).participant; upsert(p); meshWith([p]); });
    es.addEventListener("waiting-added", (e: any) => upsert(JSON.parse(e.data).participant));
    es.addEventListener("peer-left", (e: any) => {
      const gone = JSON.parse(e.data).pid;
      peers.current.get(gone)?.pc.close();
      peers.current.delete(gone);
      setRemote(r => { const c = { ...r }; delete c[gone]; return c; });
      setParts(list => list.map(p => p.pid === gone ? { ...p, state: "left" } : p));
    });
    es.addEventListener("peer-state", (e: any) => {
      const d = JSON.parse(e.data);
      setParts(list => list.map(p => p.pid === d.pid ? { ...p, ...d } : p));
    });
    es.addEventListener("admitted", () => {
      admittedRef.current = true;
      setPhase("room");
      flash("The host let you in");
      jget(`/api/live/${code}`, false).then(() => { }).catch(() => { });
      // mesh with everyone currently admitted
      setParts(prev => { meshWith(prev); return prev; });
      setTimeout(() => { setParts(prev => { meshWith(prev); return prev; }); }, 800);
    });
    es.addEventListener("denied", () => setPhase("denied"));
    es.addEventListener("removed", () => setPhase("removed"));
    es.addEventListener("ended", () => { cleanup(); setPhase("ended"); });
    es.addEventListener("chat", (e: any) => {
      const d = JSON.parse(e.data);
      setMsgs(m => [...m, d]);
      setTimeout(() => chatEnd.current?.scrollIntoView({ behavior: "smooth" }), 60);
    });
    es.addEventListener("poll", (e: any) => { setPoll({ ...JSON.parse(e.data).poll, my_vote: null }); setPanel("poll"); });
    es.addEventListener("poll-votes", (e: any) => {
      const d = JSON.parse(e.data);
      setPoll(p => p && p.id === d.poll_id ? { ...p, votes: d.votes } : p);
    });
    es.addEventListener("poll-closed", (e: any) => {
      const d = JSON.parse(e.data);
      setPoll(p => p && p.id === d.poll_id ? { ...p, state: "closed", votes: d.votes } : p);
    });
    es.addEventListener("quiz", (e: any) => {
      const q = JSON.parse(e.data).quiz;
      setQuiz(q); setQuizQ(0); setQuizFeedback({}); setQuizDeadline(Date.now() + (q.questions?.[0]?.seconds || 30) * 1000);
      setPanel("poll");
    });
    es.addEventListener("quiz-question", (e: any) => {
      const d = JSON.parse(e.data);
      setQuizQ(d.current_q);
      setQuizDeadline(Date.now() + ((quiz?.questions?.[d.current_q]?.seconds) || 30) * 1000);
    });
    es.addEventListener("quiz-closed", (e: any) => {
      setQuiz(q => q ? { ...q, state: "closed" } : q);
      setQuizDeadline(null);
    });
    es.addEventListener("signal", (e: any) => onSignal(JSON.parse(e.data)));
    es.addEventListener("force-mute", (e: any) => applyForce("force-mute", JSON.parse(e.data)));
    es.addEventListener("request-unmute", (e: any) => applyForce("request-unmute", JSON.parse(e.data)));
    es.addEventListener("force-cam-off", (e: any) => applyForce("force-cam-off", JSON.parse(e.data)));
    es.addEventListener("request-cam-on", (e: any) => applyForce("request-cam-on", JSON.parse(e.data)));
    es.addEventListener("force-stop-share", (e: any) => applyForce("force-stop-share", JSON.parse(e.data)));
  };
  const isHostNow = () => isHost;

  /* ---------- media ---------- */
  const startMedia = async () => {
    if (localStream.current) return localStream.current;
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      if (!me.cam_on) st.getVideoTracks().forEach(t => { t.enabled = false; });
      localStream.current = st;
      return st;
    } catch {
      try {
        const st = await navigator.mediaDevices.getUserMedia({ audio: true });
        localStream.current = st;
        setMe(m => ({ ...m, cam_on: false }));
        flash("Camera unavailable — joining with microphone only");
      } catch {
        flash("No camera or microphone found — you can still watch, chat and answer");
      }
      return localStream.current;
    }
  };

  const join = async () => {
    await startMedia();
    const myName = (name || "Guest").trim();
    localStorage.setItem("learnx_name", myName);
    try {
      const d = await jpost(`/api/live/${code}/join`, { name: myName });
      setPid(d.pid); pidRef.current = d.pid;
      setParts(d.room?.participants || []);
      setIsHost(!!d.you?.is_host);
      openStream(d.pid);
      if (d.you?.state === "admitted") {
        admittedRef.current = true;
        setPhase("room");
        setTimeout(() => meshWith(d.room?.participants || []), 400);
      } else {
        setPhase("waiting");
      }
    } catch (e: any) { flash(e.message); }
  };

  const cleanup = () => {
    esRef.current?.close();
    peers.current.forEach(p => p.pc.close());
    peers.current.clear();
    localStream.current?.getTracks().forEach(t => t.stop());
    screenStream.current?.getTracks().forEach(t => t.stop());
    localStream.current = null; screenStream.current = null;
  };
  React.useEffect(() => () => cleanup(), []);

  /* ---------- in-room actions ---------- */
  const apiHost = (path: string, body: any = {}) => jpost(`/api/live/${code}${path}`, body);
  const apiSelf = (path: string, body: any = {}) => jpost(`/api/live/${code}${path}`, { pid: pidRef.current, ...body }, false);

  const toggleMic = async () => {
    const next = !me.muted;
    localStream.current?.getAudioTracks().forEach(t => { t.enabled = !next; });
    setMe(m => ({ ...m, muted: next }));
    try { await apiSelf("/state", { muted: next }); } catch { }
  };
  const toggleCam = async () => {
    const next = !me.cam_on;
    localStream.current?.getVideoTracks().forEach(t => { t.enabled = next; });
    setMe(m => ({ ...m, cam_on: next }));
    try { await apiSelf("/state", { cam_on: next }); } catch { }
  };
  const toggleHand = async () => {
    const next = !me.hand;
    setMe(m => ({ ...m, hand: next }));
    try { await apiSelf("/state", { hand_raised: next }); } catch { }
  };
  const shareScreen = async () => {
    if (me.sharing) { stopShare(false); return; }
    try {
      const st = await (navigator.mediaDevices as any).getDisplayMedia({ video: true, audio: false });
      screenStream.current = st;
      const track = st.getVideoTracks()[0];
      peers.current.forEach(({ pc }) => {
        const sender = pc.getSenders().find(s => s.track?.kind === "video");
        if (sender) sender.replaceTrack(track).catch(() => { });
      });
      track.onended = () => stopShare(false);
      setMe(m => ({ ...m, sharing: true }));
      await apiSelf("/state", { sharing: true }).catch(() => { });
      flash("You are presenting — everyone can see your screen");
    } catch { flash("Screen share was cancelled"); }
  };
  const stopShare = async (silent: boolean) => {
    screenStream.current?.getTracks().forEach(t => t.stop());
    screenStream.current = null;
    const camTrack = localStream.current?.getVideoTracks()[0] || null;
    peers.current.forEach(({ pc }) => {
      const sender = pc.getSenders().find(s => s.track?.kind === "video");
      if (sender && camTrack) sender.replaceTrack(camTrack).catch(() => { });
    });
    setMe(m => ({ ...m, sharing: false }));
    await apiSelf("/state", { sharing: false }).catch(() => { });
    if (!silent) flash("Screen share stopped");
  };
  const leave = async () => {
    try { await apiSelf("/leave"); } catch { }
    cleanup();
    window.location.href = "/";
  };
  const endRoom = async () => {
    if (!confirm("End this live class for everyone?")) return;
    try { await apiHost("/end"); } catch { }
    cleanup(); setPhase("ended");
  };
  const sendChat = async () => {
    const m = chatText.trim();
    if (!m) return;
    setChatText("");
    try { await apiSelf("/chat", { message: m }); } catch (e: any) { flash(e.message); }
  };
  const vote = async (idx: number) => {
    if (!poll || poll.state !== "open") return;
    try { await apiSelf(`/polls/${poll.id}/vote`, { option_idx: idx }); setPoll(p => p ? { ...p, my_vote: idx } : p); } catch (e: any) { flash(e.message); }
  };
  const answerQuiz = async (idx: number) => {
    if (!quiz || quiz.state !== "open") return;
    try {
      const d = await apiSelf(`/quiz/${quiz.id}/answer`, { q_idx: quizQ, choice: idx });
      setQuizFeedback(f => ({ ...f, [quizQ]: !!d.correct }));
      setQuizChoice(c => ({ ...c, [quizQ]: idx }));
    } catch (e: any) { flash(e.message); }
  };

  /* ---------- quiz countdown ---------- */
  React.useEffect(() => {
    if (quizDeadline == null) return;
    const t = setInterval(() => {
      setTick(x => x + 1);
      if (Date.now() > quizDeadline) setQuizDeadline(null);
    }, 250);
    return () => clearInterval(t);
  }, [quizDeadline]);
  const secondsLeft = quizDeadline ? Math.max(0, Math.ceil((quizDeadline - Date.now()) / 1000)) : 0;

  /* ---------- derive ---------- */
  const mePart: Participant = { pid, name: name || "You", role: isHost ? "host" : "guest", state: "admitted", ...me, hand_raised: me.hand, cam_on: me.cam_on, sharing: me.sharing, muted: me.muted };
  const inRoom = parts.filter(p => p.state === "admitted");
  const waiting = parts.filter(p => p.state === "waiting");
  const selfStream = me.sharing && screenStream.current ? screenStream.current : localStream.current;
  const others = inRoom.filter(p => p.pid !== pid);
  const sharer = inRoom.find(p => p.sharing && p.pid !== pid);
  const link = typeof window !== "undefined" ? window.location.origin + `/live/${code}` : `/live/${code}`;

  /* =============================== render =============================== */
  if (phase === "loading") {
    return <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading live class…</div>;
  }
  if (phase === "notfound") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 px-6 text-center text-slate-200">
        <div className="rounded-2xl bg-slate-800 p-5"><HelpCircle className="h-8 w-8 text-slate-400" /></div>
        <h1 className="text-xl font-bold">This live class link is not valid</h1>
        <p className="max-w-sm text-sm text-slate-400">The link may have expired or the class was removed. Ask your teacher to share the current link.</p>
        <a href="/" className="mt-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-600">Go to LearnX</a>
      </div>
    );
  }
  if (phase === "denied" || phase === "removed" || phase === "ended") {
    const map = {
      denied: { t: "You were not let in", s: "The host declined your request to join this live class." },
      removed: { t: "Removed from the class", s: "The host removed you from this live class." },
      ended: { t: "This live class has ended", s: info?.klass ? `“${info.klass.title}” has ended. Thank you for joining!` : "The host ended the meeting for everyone." },
    }[phase];
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 px-6 text-center text-slate-200">
        <div className="rounded-2xl bg-slate-800 p-5">{phase === "ended" ? <ShieldCheck className="h-8 w-8 text-emerald-400" /> : <LogOut className="h-8 w-8 text-slate-400" />}</div>
        <h1 className="text-xl font-bold">{map.t}</h1>
        <p className="max-w-sm text-sm text-slate-400">{map.s}</p>
        <a href="/" className="mt-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-600">Back to LearnX</a>
      </div>
    );
  }

  if (phase === "prejoin") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-8">
        <div className="w-full max-w-3xl overflow-hidden rounded-3xl bg-slate-900 ring-1 ring-white/10">
          <div className="grid md:grid-cols-2">
            <div className="relative flex min-h-[280px] items-center justify-center bg-slate-800">
              <video id="prejoin-cam" autoPlay playsInline muted className="h-full w-full object-cover"
                ref={(v) => { if (v) startMedia().then(st => { if (st && v.srcObject !== st) v.srcObject = st; }); }} />
              <span className="absolute left-3 top-3 rounded-lg bg-slate-900/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">
                {info?.klass?.title || "Live class"}
              </span>
            </div>
            <div className="flex flex-col justify-center gap-4 p-7">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-400">Live digital classroom</p>
                <h1 className="mt-1 text-2xl font-bold text-white">{info?.klass?.title || "Live class"}</h1>
                <p className="mt-1 text-[13px] text-slate-400">Host: {info?.klass?.host_name}{info?.klass?.subject ? ` · ${info.klass.subject}` : ""}</p>
                {info?.klass?.status === "live" && (
                  <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2.5 py-1 text-[11px] font-bold text-red-400">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" /> LIVE · {info.admitted_count} in the room
                  </span>
                )}
              </div>
              {!isHost && (
                <label className="block">
                  <span className="text-[11.5px] font-semibold text-slate-400">Your name</span>
                  <input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Aarav Sharma (VII-B)"
                    className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-[14px] text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none" />
                </label>
              )}
              <button onClick={join}
                className="rounded-xl bg-indigo-500 px-5 py-3 text-[15px] font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-600">
                {isHost ? "Start hosting" : "Ask to join"}
              </button>
              <p className="text-[11.5px] leading-relaxed text-slate-500">
                {isHost
                  ? "You created this link — you are the host with full controls: admit people, mute anyone, present, run polls and quizzes."
                  : "You will wait in the waiting room until the host lets you in — exactly like Google Meet."}
              </p>
            </div>
          </div>
        </div>
        {toast && <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-slate-800 px-4 py-2.5 text-[13px] text-white shadow-xl ring-1 ring-white/10">{toast}</div>}
      </div>
    );
  }

  if (phase === "waiting") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-slate-950 px-6 text-center text-slate-200">
        <div className="relative">
          <span className="flex h-20 w-20 items-center justify-center rounded-full text-2xl font-bold text-white shadow-xl"
            style={{ background: `linear-gradient(135deg, hsl(${hue(name || "?")} 55% 45%), hsl(${(hue(name || "?") + 40) % 360} 55% 35%))` }}>{initials(name || "?")}</span>
          <span className="absolute -inset-2 animate-ping rounded-full border-2 border-indigo-500/40" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-white">Waiting for the host to let you in…</h1>
          <p className="mt-1.5 max-w-sm text-[13px] text-slate-400">“{info?.klass?.title}” · hosted by {info?.klass?.host_name}. Keep this tab open.</p>
        </div>
        <div className="flex items-center gap-3">
          <Ctrl on={!me.muted} onClick={toggleMic} title={me.muted ? "Unmute" : "Mute"}>{me.muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}</Ctrl>
          <Ctrl on={me.cam_on} onClick={toggleCam} title={me.cam_on ? "Turn camera off" : "Turn camera on"}>{me.cam_on ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}</Ctrl>
          <button onClick={leave} className="rounded-full bg-slate-800 px-5 py-2.5 text-[13px] font-semibold text-slate-300 hover:bg-slate-700">Cancel</button>
        </div>
        {toast && <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-slate-800 px-4 py-2.5 text-[13px] text-white shadow-xl ring-1 ring-white/10">{toast}</div>}
      </div>
    );
  }

  /* ---------------- in room ---------------- */
  const pollTotal = poll ? Object.values(poll.votes || {}).reduce((a: number, b: any) => a + Number(b), 0) : 0;
  return (
    <div className="flex h-screen flex-col bg-slate-950 text-slate-100">
      {/* header */}
      <header className="flex items-center gap-3 border-b border-white/5 px-4 py-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-[13px] font-black text-white">LX</span>
        <div className="min-w-0">
          <h1 className="truncate text-[14.5px] font-bold text-white">{info?.klass?.title || "Live class"}</h1>
          <p className="text-[11.5px] text-slate-400">Host: {info?.klass?.host_name}{info?.klass?.subject ? ` · ${info.klass.subject}` : ""}</p>
        </div>
        <span className="ml-2 inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2.5 py-1 text-[11px] font-bold text-red-400">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" /> LIVE
        </span>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={() => { navigator.clipboard?.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800); }}
            className="hidden items-center gap-1.5 rounded-full bg-slate-800 px-3.5 py-2 text-[12px] font-semibold text-slate-200 ring-1 ring-white/10 hover:bg-slate-700 sm:flex">
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />} {copied ? "Link copied" : `Invite · ${code}`}
          </button>
          {isHost && waiting.length > 0 && (
            <button onClick={() => setPanel("people")} className="flex items-center gap-1.5 rounded-full bg-amber-400 px-3.5 py-2 text-[12px] font-bold text-slate-900 hover:bg-amber-300">
              <Users className="h-3.5 w-3.5" /> {waiting.length} waiting
            </button>
          )}
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* stage */}
        <main className="flex min-w-0 flex-1 flex-col gap-3 p-3 sm:p-4">
          {sharer ? (
            <>
              <div className="min-h-0 flex-1">
                <Tile p={sharer} stream={remote[sharer.pid] || null} isSelf={false} big />
              </div>
              <div className="lx-scroll-hide flex gap-2.5 overflow-x-auto pb-1">
                <div className="w-44 shrink-0"><Tile p={mePart} stream={selfStream} isSelf /></div>
                {others.filter(p => p.pid !== sharer.pid).map(p => (
                  <div key={p.pid} className="w-44 shrink-0"><Tile p={p} stream={remote[p.pid] || null} isSelf={false} /></div>
                ))}
              </div>
            </>
          ) : (
            <div className="grid min-h-0 flex-1 gap-3 overflow-y-auto"
              style={{ gridTemplateColumns: `repeat(${Math.min(inRoom.length || 1, 3)}, minmax(0,1fr))` }}>
              {mePart && <Tile p={mePart} stream={selfStream} isSelf />}
              {others.map(p => <Tile key={p.pid} p={p} stream={remote[p.pid] || null} isSelf={false} />)}
            </div>
          )}
          {/* active poll / quiz banner (non-panel) */}
          {poll && quiz && null}
        </main>

        {/* side panel */}
        {panel !== "none" && (
          <aside className="flex w-[340px] shrink-0 flex-col border-l border-white/5 bg-slate-900">
            <div className="flex items-center justify-between border-b border-white/5 px-4 py-3">
              <span className="text-[13px] font-bold text-white">
                {panel === "chat" ? "In-class chat" : panel === "people" ? `People (${inRoom.length + waiting.length})` : "Polls & quiz"}
              </span>
              <button onClick={() => setPanel("none")} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"><X className="h-4 w-4" /></button>
            </div>

            {panel === "chat" && (
              <>
                <div className="lx-scroll flex-1 space-y-3 overflow-y-auto px-4 py-3">
                  {msgs.length === 0 && <p className="pt-8 text-center text-[12.5px] text-slate-500">Messages appear here — say hello 👋</p>}
                  {msgs.map((m, i) => (
                    <div key={i} className={m.pid === pid ? "text-right" : ""}>
                      <div className={`inline-block max-w-[85%] rounded-2xl px-3.5 py-2 text-left text-[13px] leading-snug ${m.pid === pid ? "bg-indigo-500 text-white" : "bg-slate-800 text-slate-100"}`}>
                        {m.pid !== pid && <span className="mb-0.5 block text-[10.5px] font-bold text-slate-400">{m.name}</span>}
                        {m.message}
                      </div>
                    </div>
                  ))}
                  <div ref={chatEnd} />
                </div>
                <div className="flex gap-2 border-t border-white/5 p-3">
                  <input value={chatText} onChange={e => setChatText(e.target.value)} onKeyDown={e => { if (e.key === "Enter") sendChat(); }}
                    placeholder="Send a message…" className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-[13px] text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none" />
                  <button onClick={sendChat} className="rounded-xl bg-indigo-500 px-3.5 text-white hover:bg-indigo-600"><Send className="h-4 w-4" /></button>
                </div>
              </>
            )}

            {panel === "people" && (
              <div className="lx-scroll flex-1 space-y-4 overflow-y-auto px-4 py-3">
                {waiting.length > 0 && (
                  <div>
                    <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-amber-400">Waiting to join ({waiting.length})</p>
                    {waiting.map(p => (
                      <div key={p.pid} className="mb-2 flex items-center gap-3 rounded-xl bg-slate-800/70 p-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white"
                          style={{ background: `linear-gradient(135deg, hsl(${hue(p.name)} 55% 45%), hsl(${(hue(p.name) + 40) % 360} 55% 35%))` }}>{initials(p.name)}</span>
                        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-white">{p.name}</span>
                        {isHost ? (
                          <span className="flex gap-1.5">
                            <button onClick={() => apiHost(`/admit`, { pid: p.pid }).catch((e: any) => flash(e.message))}
                              className="rounded-lg bg-emerald-500 px-3 py-1.5 text-[11.5px] font-bold text-white hover:bg-emerald-600">Admit</button>
                            <button onClick={() => apiHost(`/deny`, { pid: p.pid }).catch(() => { })}
                              className="rounded-lg bg-slate-700 px-3 py-1.5 text-[11.5px] font-bold text-slate-200 hover:bg-slate-600">Deny</button>
                          </span>
                        ) : <Clock className="h-4 w-4 text-amber-400" />}
                      </div>
                    ))}
                  </div>
                )}
                <div>
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">In the room ({inRoom.length})</p>
                  {inRoom.map(p => (
                    <div key={p.pid} className="mb-1.5 flex items-center gap-3 rounded-xl bg-slate-800/40 p-2.5">
                      <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white"
                        style={{ background: `linear-gradient(135deg, hsl(${hue(p.name)} 55% 45%), hsl(${(hue(p.name) + 40) % 360} 55% 35%))` }}>
                        {initials(p.name)}
                        {p.hand_raised && <span className="absolute -right-1 -top-1 rounded-full bg-amber-400 p-0.5 text-slate-900"><Hand className="h-2.5 w-2.5" /></span>}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-white">{p.name}{p.pid === pid ? " (you)" : ""}</span>
                        <span className="block text-[10.5px] text-slate-400">{p.role === "host" ? "Host" : "Participant"}{p.muted ? " · muted" : ""}{p.sharing ? " · presenting" : ""}</span>
                      </span>
                      {isHost && p.pid !== pid && (
                        <span className="flex gap-1">
                          <button title={p.muted ? "Ask to unmute" : "Mute"} onClick={() => apiHost(`/mute`, { pid: p.pid, muted: !p.muted }).catch((e: any) => flash(e.message))}
                            className="rounded-lg bg-slate-700 p-1.5 text-slate-200 hover:bg-slate-600">{p.muted ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}</button>
                          <button title={p.cam_on ? "Turn camera off" : "Ask for camera"} onClick={() => apiHost(`/cam`, { pid: p.pid, on: !p.cam_on }).catch(() => { })}
                            className="rounded-lg bg-slate-700 p-1.5 text-slate-200 hover:bg-slate-600">{p.cam_on ? <VideoOff className="h-3.5 w-3.5" /> : <Video className="h-3.5 w-3.5" />}</button>
                          {p.sharing && <button title="Stop their presentation" onClick={() => apiHost(`/stop-share`, { pid: p.pid }).catch(() => { })}
                            className="rounded-lg bg-slate-700 p-1.5 text-slate-200 hover:bg-slate-600"><MonitorUp className="h-3.5 w-3.5" /></button>}
                          <button title="Remove from class" onClick={() => { if (confirm(`Remove ${p.name} from this class?`)) apiHost(`/remove`, { pid: p.pid }).catch(() => { }); }}
                            className="rounded-lg bg-red-500/90 p-1.5 text-white hover:bg-red-600"><LogOut className="h-3.5 w-3.5" /></button>
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                {isHost && inRoom.length > 1 && (
                  <button onClick={() => apiHost(`/mute-all`).then((d: any) => flash(`Muted ${d.muted} participants`)).catch((e: any) => flash(e.message))}
                    className="w-full rounded-xl border border-slate-700 py-2.5 text-[12.5px] font-semibold text-slate-200 hover:bg-slate-800">Mute everyone</button>
                )}
              </div>
            )}

            {panel === "poll" && (
              <div className="lx-scroll flex-1 space-y-5 overflow-y-auto px-4 py-3">
                {/* live poll */}
                {poll ? (
                  <div className="rounded-2xl bg-slate-800/60 p-4 ring-1 ring-white/5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[13.5px] font-bold text-white">{poll.question}</p>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${poll.state === "open" ? "bg-emerald-500/20 text-emerald-400" : "bg-slate-700 text-slate-300"}`}>
                        {poll.state === "open" ? "OPEN" : "CLOSED"}
                      </span>
                    </div>
                    <div className="mt-3 space-y-2">
                      {poll.options.map((opt, i) => {
                        const v = Number(poll.votes?.[i] || 0);
                        const pct = pollTotal ? Math.round(v / pollTotal * 100) : 0;
                        const mine = poll.my_vote === i;
                        return (
                          <div key={i}>
                            {isHost || poll.state === "closed" ? (
                              <div className="relative overflow-hidden rounded-xl bg-slate-700/60 ring-1 ring-white/5">
                                <div className="absolute inset-y-0 left-0 bg-indigo-500/40" style={{ width: `${pct}%` }} />
                                <div className="relative flex items-center justify-between px-3.5 py-2.5 text-[13px]">
                                  <span className={mine ? "font-bold text-white" : "text-slate-200"}>{mine ? "✓ " : ""}{opt}</span>
                                  <span className="font-bold text-indigo-300">{v} · {pct}%</span>
                                </div>
                              </div>
                            ) : (
                              <button onClick={() => vote(i)} disabled={poll.my_vote != null}
                                className={`w-full rounded-xl px-3.5 py-2.5 text-left text-[13px] font-semibold transition ${poll.my_vote === i ? "bg-indigo-500 text-white" : "bg-slate-700/60 text-slate-200 ring-1 ring-white/5 hover:bg-slate-600"}`}>
                                {opt}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <p className="mt-2.5 text-[11px] text-slate-400">{pollTotal} vote{pollTotal === 1 ? "" : "s"}</p>
                    {isHost && poll.state === "open" && (
                      <button onClick={() => apiHost(`/polls/${poll.id}/close`).catch(() => { })}
                        className="mt-3 w-full rounded-xl bg-slate-700 py-2 text-[12px] font-bold text-white hover:bg-slate-600">Close poll & show results</button>
                    )}
                  </div>
                ) : (
                  <p className="pt-6 text-center text-[12.5px] text-slate-500">No poll yet{isHost ? " — launch one below" : ""}.</p>
                )}

                {/* live quiz */}
                {quiz && (
                  <div className="rounded-2xl bg-slate-800/60 p-4 ring-1 ring-white/5">
                    <div className="flex items-center justify-between">
                      <p className="text-[13.5px] font-bold text-white">{quiz.title}</p>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${quiz.state === "open" ? "bg-sky-500/20 text-sky-400" : "bg-slate-700 text-slate-300"}`}>
                        {quiz.state === "open" ? `Q${quizQ + 1}/${quiz.questions.length}` : "CLOSED"}
                      </span>
                    </div>
                    {quiz.state === "open" ? (
                      <>
                        <p className="mt-2.5 text-[14px] font-semibold text-white">{quiz.questions[quizQ]?.q}</p>
                        <div className="mt-3 space-y-2">
                          {quiz.questions[quizQ]?.options.map((opt, i) => (
                            <button key={i} onClick={() => answerQuiz(i)} disabled={quizFeedback[quizQ] !== undefined}
                              className={`w-full rounded-xl px-3.5 py-2.5 text-left text-[13px] font-semibold transition ${quizFeedback[quizQ] === undefined ? "bg-slate-700/60 text-slate-200 ring-1 ring-white/5 hover:bg-slate-600" : quizChoice[quizQ] === i ? (quizFeedback[quizQ] ? "bg-emerald-500 text-white" : "bg-amber-500 text-white") : "bg-slate-700 text-slate-400"}`}>
                              {opt}
                            </button>
                          ))}
                        </div>
                        {quizFeedback[quizQ] !== undefined && (
                          <p className={`mt-2 text-[12px] font-bold ${quizFeedback[quizQ] ? "text-emerald-400" : "text-amber-400"}`}>
                            {quizFeedback[quizQ] ? "Correct! 🎉" : "Not quite — the host will discuss the answer."}
                          </p>
                        )}
                        {quizDeadline && !isHost && (
                          <p className="mt-2 flex items-center gap-1.5 text-[12px] font-bold text-sky-400"><Clock className="h-3.5 w-3.5" /> {secondsLeft}s left</p>
                        )}
                        {isHost && (
                          <div className="mt-3 flex gap-2">
                            {quizQ > 0 && <button onClick={() => apiHost(`/quiz/${quiz.id}/next`, { q: quizQ - 1 }).catch(() => { })} className="flex-1 rounded-xl bg-slate-700 py-2 text-[12px] font-bold text-white hover:bg-slate-600">Previous</button>}
                            {quizQ < quiz.questions.length - 1
                              ? <button onClick={() => { apiHost(`/quiz/${quiz.id}/next`, { q: quizQ + 1 }).catch(() => { }); setQuizDeadline(Date.now() + (quiz.questions[quizQ + 1]?.seconds || 30) * 1000); }} className="flex-1 rounded-xl bg-sky-500 py-2 text-[12px] font-bold text-white hover:bg-sky-600">Next question →</button>
                              : <button onClick={() => apiHost(`/quiz/${quiz.id}/close`).catch(() => { })} className="flex-1 rounded-xl bg-slate-700 py-2 text-[12px] font-bold text-white hover:bg-slate-600">Close quiz</button>}
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="mt-2 text-[12.5px] text-slate-400">Quiz closed — check the class report for the answer summary.</p>
                    )}
                  </div>
                )}

                {/* host launchers */}
                {isHost && (
                  <div className="space-y-4 rounded-2xl border border-dashed border-slate-700 p-4">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-400">Launch a poll</p>
                      <input value={pollDraft.question} onChange={e => setPollDraft(d => ({ ...d, question: e.target.value }))} placeholder="Question, e.g. Was today's concept clear?"
                        className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-[12.5px] text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none" />
                      {pollDraft.options.map((o, i) => (
                        <input key={i} value={o} onChange={e => setPollDraft(d => ({ ...d, options: d.options.map((x, j) => j === i ? e.target.value : x) }))}
                          placeholder={`Option ${i + 1}`}
                          className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-[12.5px] text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none" />
                      ))}
                      <div className="mt-2 flex gap-2">
                        {pollDraft.options.length < 4 && (
                          <button onClick={() => setPollDraft(d => ({ ...d, options: [...d.options, ""] }))}
                            className="rounded-lg bg-slate-800 px-3 py-1.5 text-[11.5px] font-bold text-slate-300 hover:bg-slate-700">+ option</button>
                        )}
                        <button
                          onClick={() => apiHost(`/polls`, { question: pollDraft.question, options: pollDraft.options.filter(Boolean) })
                            .then(() => setPollDraft({ question: "", options: ["", ""] }))
                            .catch((e: any) => flash(e.message))}
                          className="flex-1 rounded-xl bg-indigo-500 py-2 text-[12px] font-bold text-white hover:bg-indigo-600">Launch poll</button>
                      </div>
                    </div>
                    <div className="border-t border-slate-700/60 pt-4">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-sky-400">Start a timed quiz / Q&amp;A</p>
                      <input value={quizDraft.title} onChange={e => setQuizDraft(d => ({ ...d, title: e.target.value }))} placeholder="Quiz title"
                        className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-[12.5px] text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none" />
                      {quizDraft.questions.map((q, qi) => (
                        <div key={qi} className="mt-3 rounded-xl bg-slate-800/60 p-3">
                          <input value={q.q} onChange={e => setQuizDraft(d => ({ ...d, questions: d.questions.map((x, j) => j === qi ? { ...x, q: e.target.value } : x) }))}
                            placeholder={`Question ${qi + 1}`} className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-[12.5px] text-white placeholder:text-slate-500 focus:outline-none" />
                          <div className="mt-2 grid grid-cols-2 gap-2">
                            {q.options.map((o, oi) => (
                              <button key={oi} onClick={() => setQuizDraft(d => ({ ...d, questions: d.questions.map((x, j) => j === qi ? { ...x, answer: oi } : x) }))}
                                className={`rounded-lg px-2.5 py-1.5 text-left text-[11.5px] font-semibold ring-1 ${q.answer === oi ? "bg-emerald-500/20 text-emerald-300 ring-emerald-500/50" : "bg-slate-800 text-slate-300 ring-slate-700 hover:bg-slate-700"}`}>
                                {q.answer === oi ? "✓ " : ""}{oi === 0 ? "A" : "B"}: {o || "…"}
                              </button>
                            ))}
                          </div>
                          <div className="mt-2 grid grid-cols-2 gap-2">
                            {q.options.map((o, oi) => (
                              <input key={oi} value={o} onChange={e => setQuizDraft(d => ({ ...d, questions: d.questions.map((x, j) => j === qi ? { ...x, options: x.options.map((y, k) => k === oi ? e.target.value : y) } : x) }))}
                                placeholder={`Option ${oi + 1}`} className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-[12px] text-white placeholder:text-slate-500 focus:outline-none" />
                            ))}
                          </div>
                          <div className="mt-2 flex items-center gap-2">
                            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">Seconds
                              <input type="number" min={5} max={300} value={q.seconds} onChange={e => setQuizDraft(d => ({ ...d, questions: d.questions.map((x, j) => j === qi ? { ...x, seconds: Number(e.target.value) || 30 } : x) }))}
                                className="w-16 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[12px] text-white focus:outline-none" /></label>
                          </div>
                        </div>
                      ))}
                      <div className="mt-2.5 flex gap-2">
                        <button onClick={() => setQuizDraft(d => ({ ...d, questions: [...d.questions, { q: "", options: ["", ""], answer: 0, seconds: 30 }] }))}
                          className="rounded-lg bg-slate-800 px-3 py-1.5 text-[11.5px] font-bold text-slate-300 hover:bg-slate-700">+ question</button>
                        <button
                          onClick={() => apiHost(`/quiz`, {
                            title: quizDraft.title || "Quick quiz",
                            questions: quizDraft.questions.map(q => ({ ...q, options: q.options.filter(Boolean) })),
                          }).then(() => setQuizDraft({ title: "", questions: [{ q: "", options: ["", ""], answer: 0, seconds: 30 }] }))
                            .catch((e: any) => flash(e.message))}
                          className="flex-1 rounded-xl bg-sky-500 py-2 text-[12px] font-bold text-white hover:bg-sky-600">Start quiz</button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* control bar */}
      <footer className="flex items-center justify-center gap-2.5 border-t border-white/5 bg-slate-900 px-4 py-3 sm:gap-3">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <Ctrl on={!me.muted} onClick={toggleMic} title={me.muted ? "Unmute microphone" : "Mute microphone"}>{me.muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}</Ctrl>
          <Ctrl on={me.cam_on} onClick={toggleCam} title={me.cam_on ? "Turn camera off" : "Turn camera on"}>{me.cam_on ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}</Ctrl>
          <Ctrl on={me.sharing} onClick={shareScreen} title={me.sharing ? "Stop presenting" : "Present screen"}><MonitorUp className="h-5 w-5" /></Ctrl>
          <Ctrl active={me.hand} onClick={toggleHand} title="Raise hand"><Hand className="h-5 w-5" /></Ctrl>
        </div>
        <div className="mx-2 h-8 w-px bg-white/10" />
        <div className="flex items-center gap-2.5 sm:gap-3">
          <Ctrl active={panel === "chat"} onClick={() => setPanel(p => p === "chat" ? "none" : "chat")} title="Chat"><MessageSquare className="h-5 w-5" /></Ctrl>
          <Ctrl active={panel === "people"} onClick={() => setPanel(p => p === "people" ? "none" : "people")} title="People"><Users className="h-5 w-5" /></Ctrl>
          <Ctrl active={panel === "poll"} onClick={() => setPanel(p => p === "poll" ? "none" : "poll")} title="Polls & quiz"><BarChart3 className="h-5 w-5" /></Ctrl>
        </div>
        <div className="mx-2 h-8 w-px bg-white/10" />
        {isHost ? (
          <button onClick={endRoom} title="End class for everyone"
            className="flex h-11 items-center gap-2 rounded-full bg-red-500 px-5 text-[13px] font-bold text-white hover:bg-red-600">
            <PhoneOff className="h-4.5 w-4.5" /> End
          </button>
        ) : (
          <button onClick={leave} title="Leave class"
            className="flex h-11 items-center gap-2 rounded-full bg-red-500 px-5 text-[13px] font-bold text-white hover:bg-red-600">
            <PhoneOff className="h-4.5 w-4.5" /> Leave
          </button>
        )}
      </footer>

      {toast && <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-slate-800 px-4 py-2.5 text-[13px] text-white shadow-xl ring-1 ring-white/10">{toast}</div>}
    </div>
  );
}
