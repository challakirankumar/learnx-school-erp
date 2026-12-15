"use client";
import { NLOC } from "@/lib/school/locale";
// Live Digital Classroom room page (public join link: /live/<meet-style-code>).
// Google-Meet-style flow: room info → pre-join (name + mic/cam) → waiting room
// (host admits) → in-meeting: video grid, host presentation, chat, Q&A,
// polls, timed quizzes, full host control (admit/deny/mute/unmute/remove/end).
import * as React from "react";
import {
  Mic, MicOff, Video as VideoIcon, VideoOff, Presentation as PresentationIcon, Hand, MessageSquare, Users,
  Activity, PhoneOff, Copy, Check, X, Radio, Loader2, ShieldCheck, Clock, Send, ChevronRight,
  BarChart3, HelpCircle, Crown, Volume2, VolumeX, Sparkles, AlertTriangle, LogIn, Square,
} from "lucide-react";
import { api } from "@/lib/school/api";
import { useLiveSession, type PeerInfo } from "./use-live-session";
import { cn } from "@/lib/utils";

const ROLE_HINTS = ["Student", "Teacher", "Parent", "Guest"];

function hue(name: string) {
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}
function Avatar({ name, size = 44, ring }: { name: string; size?: number; ring?: boolean }) {
  const h = hue(name || "?");
  const initials = (name || "?").split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();
  return (
    <span className={cn("inline-flex select-none items-center justify-center rounded-full font-bold text-white",
      ring && "ring-2 ring-white/70")}
      style={{ width: size, height: size, fontSize: size * 0.36, background: `linear-gradient(135deg, hsl(${h} 55% 42%), hsl(${(h + 40) % 360} 60% 30%))` }}>
      {initials}
    </span>
  );
}

/** Media tile — keeps the <video> in the DOM (audio keeps playing when camera is off). */
function VideoTile({ name, stream, camOn, micOn, self, host, hand, sharing, net, title }: {
  name: string; stream: MediaStream | null; camOn: boolean; micOn: boolean; self?: boolean;
  host?: boolean; hand?: boolean; sharing?: boolean; net?: string; title?: string | null;
}) {
  const ref = React.useRef<HTMLVideoElement>(null);
  React.useEffect(() => {
    if (ref.current && stream) { ref.current.srcObject = stream; ref.current.play().catch(() => { }); }
  }, [stream]);
  const showVideo = !!(stream && (self ? camOn : camOn));
  return (
    <div className={cn("relative flex aspect-video items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-[#1B2340] to-[#111731] ring-1 ring-white/10",
      sharing && "ring-2 ring-[#5EC16A]/70")}>
      <video ref={ref} playsInline muted={self} className={cn("h-full w-full object-cover", !showVideo && "hidden")} />
      {!showVideo && <Avatar name={name} size={72} ring={!!net && net !== "connected"} />}
      {/* name chip */}
      <span className="absolute bottom-2 left-2 flex max-w-[85%] items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[12px] font-semibold text-white backdrop-blur-sm">
        {host && <Crown className="h-3.5 w-3.5 shrink-0 text-[#FFC24B]" />}
        <span className="truncate">{name}{self ? " (you)" : ""}</span>
      </span>
      <span className="absolute bottom-2 right-2 flex items-center gap-1.5">
        {hand && <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FFC24B] text-[#7A5A00] shadow" title="Hand raised"><Hand className="h-3.5 w-3.5" /></span>}
        {micOn ? <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm"><Mic className="h-3.5 w-3.5" /></span>
          : <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#C93A32] text-white" title="Muted"><MicOff className="h-3.5 w-3.5" /></span>}
      </span>
      {title && <span className="absolute left-2 top-2 rounded-md bg-white/12 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white/80">{title}</span>}
      {net && net === "connected" && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#5EC16A]" title="Connected" />}
    </div>
  );
}

function Presentation({ stream, label }: { stream: MediaStream | null; label: string }) {
  const ref = React.useRef<HTMLVideoElement>(null);
  React.useEffect(() => {
    if (ref.current && stream) { ref.current.srcObject = stream; ref.current.play().catch(() => { }); }
  }, [stream]);
  return (
    <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-2xl bg-[#0B0F1C] ring-1 ring-white/10">
      <video ref={ref} playsInline className="h-full w-full object-contain" />
      <span className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-[#5EC16A]/20 px-3 py-1 text-[11.5px] font-bold text-[#5EC16A]">
        <PresentationIcon className="h-3.5 w-3.5" /> {label} is presenting
      </span>
    </div>
  );
}

/* ---------------- pre-join / status screens ---------------- */
function CenterCard({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#0E1428] via-[#131A33] to-[#0A0E1E] px-4 py-10">
      <div className={cn("w-full rounded-3xl bg-white p-8 shadow-2xl", wide ? "max-w-xl" : "max-w-md")}>{children}</div>
    </div>
  );
}

function fmtWhen(s?: string) {
  if (!s) return "—";
  try { return new Date(s.length <= 16 ? s + ":00" : s).toLocaleString(NLOC(), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); }
  catch { return s; }
}

/* ---------------- the room page ---------------- */
export function LiveRoom({ code }: { code: string }) {
  const [info, setInfo] = React.useState<any>(null);
  const [infoErr, setInfoErr] = React.useState<string | null>(null);
  const [me, setMe] = React.useState<any>(null);
  const [tick, setTick] = React.useState(0);

  // room info poll (also detects host pressing Start)
  const loadInfo = React.useCallback(async () => {
    try {
      const r = await api<any>(`/api/live/rooms/${code}`);
      setInfo(r); setInfoErr(null);
    } catch (e: any) { setInfoErr(e.message || "Could not load this class"); }
  }, [code]);
  React.useEffect(() => { loadInfo(); }, [loadInfo]);
  React.useEffect(() => {
    const meApi = localStorage.getItem("learnx_token");
    if (!meApi) return;
    api<any>("/api/auth/me").then(r => setMe(r.user)).catch(() => { });
  }, []);
  React.useEffect(() => {
    if (info?.status === "Scheduled") { const t = setInterval(loadInfo, 4000); return () => clearInterval(t); }
  }, [info?.status, loadInfo]);

  const s = useLiveSession(code);
  const isHostSide = s.isHost || (!!me && info?.host_user_id === me.id);

  React.useEffect(() => {
    if (s.me?.role === "host" && info && info.status === "Scheduled") {
      // host landed on a scheduled room — flip it live so the class can gather
      api(`/api/live/sessions/${info.id}/start`, { method: "POST" }).then(loadInfo).catch(() => { });
    }
  }, [s.me?.role, info?.status]);

  React.useEffect(() => { const t = setInterval(() => setTick(x => x + 1), 1000); return () => clearInterval(t); }, []);

  // ---------- screens ----------
  if (s.phase === "loading" && !info) {
    return <CenterCard><div className="flex items-center justify-center gap-3 py-10 text-[#4A5466]"><Loader2 className="h-5 w-5 animate-spin text-[#273FA8]" /> Loading live classroom…</div></CenterCard>;
  }
  if (infoErr && !info) {
    return (
      <CenterCard>
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-[#C93A32]" />
          <div>
            <h1 className="text-lg font-bold text-[#101729]">This link is not valid</h1>
            <p className="mt-1 text-[13px] leading-relaxed text-[#4A5466]">{infoErr}. Ask your teacher to resend the live class link.</p>
          </div>
        </div>
      </CenterCard>
    );
  }
  if (info && info.status === "Ended" && s.phase !== "room") {
    return (
      <CenterCard>
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-[#273FA8]" />
          <div>
            <h1 className="text-lg font-bold text-[#101729]">This live class has ended</h1>
            <p className="mt-1 text-[13px] text-[#4A5466]">{info.title} · hosted by {info.host}</p>
            <p className="mt-2 text-[12.5px] text-[#4A5466]">Your teacher can share the summary and recording from LMS → Live Classes.</p>
          </div>
        </div>
      </CenterCard>
    );
  }
  if (info && (info.status === "Scheduled" || info.status === "Cancelled") && (s.phase === "loading" || s.phase === "prejoin")) {
    return (
      <CenterCard>
        <div className="flex items-start gap-3">
          <Clock className="mt-0.5 h-6 w-6 shrink-0 text-[#273FA8]" />
          <div className="flex-1">
            <h1 className="text-lg font-bold text-[#101729]">{info.title}</h1>
            <p className="mt-0.5 text-[13px] text-[#4A5466]">{info.subject} · host {info.host} ({info.host_role})</p>
            <p className="mt-1 text-[12.5px] text-[#4A5466]">Scheduled {fmtWhen(info.scheduled_start)} → {fmtWhen(info.scheduled_end)}</p>
            {isHostSide ? (
              <>
                <p className="mt-3 text-[12.5px] font-medium text-[#C9822E]">The class is not live yet. When you are ready, students waiting here can join instantly.</p>
                <button onClick={async () => { await api(`/api/live/sessions/${info.id}/start`, { method: "POST" }); loadInfo(); }}
                  className="mt-3 inline-flex items-center gap-2 rounded-full bg-[#273FA8] px-5 py-2.5 text-[13px] font-bold text-white shadow-lg transition-all hover:bg-[#1D3390]">
                  <Radio className="h-4 w-4" /> Start the class now
                </button>
              </>
            ) : (
              <p className="mt-3 flex items-center gap-2 text-[12.5px] font-medium text-[#4A5466]"><Loader2 className="h-4 w-4 animate-spin text-[#273FA8]" /> Waiting for the host to start the class… (this page checks every few seconds)</p>
            )}
          </div>
        </div>
      </CenterCard>
    );
  }

  if (s.phase === "denied") {
    return (
      <CenterCard>
        <div className="flex items-start gap-3">
          <X className="mt-0.5 h-6 w-6 shrink-0 text-[#C93A32]" />
          <div>
            <h1 className="text-lg font-bold text-[#101729]">The host declined your request</h1>
            <p className="mt-1 text-[13px] text-[#4A5466]">You were not admitted to {info?.title}. Please contact your teacher.</p>
          </div>
        </div>
      </CenterCard>
    );
  }
  if (s.phase === "removed") {
    return (
      <CenterCard>
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-[#C93A32]" />
          <div>
            <h1 className="text-lg font-bold text-[#101729]">You were removed from the class</h1>
            <p className="mt-1 text-[13px] text-[#4A5466]">The host removed you from {info?.title}.</p>
          </div>
        </div>
      </CenterCard>
    );
  }
  if (s.phase === "error") {
    return (
      <CenterCard>
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-[#C9822E]" />
          <div>
            <h1 className="text-lg font-bold text-[#101729]">Connection problem</h1>
            <p className="mt-1 text-[13px] text-[#4A5466]">{s.banner || "Cannot reach the live classroom service."}</p>
            <button onClick={() => location.reload()} className="mt-3 rounded-full bg-[#273FA8] px-4 py-2 text-[13px] font-bold text-white">Retry</button>
          </div>
        </div>
      </CenterCard>
    );
  }

  if (s.phase === "waiting") {
    return (
      <CenterCard>
        <div className="flex flex-col items-center py-4 text-center">
          <span className="relative flex h-16 w-16 items-center justify-center">
            <span className="absolute inset-0 animate-ping rounded-full bg-[#273FA8]/25" />
            <Avatar name={s.me?.name || "?"} size={56} />
          </span>
          <h1 className="mt-4 text-lg font-bold text-[#101729]">Asking to be let in…</h1>
          <p className="mt-1 text-[13px] text-[#4A5466]">{info?.title} · host {info?.host} has been notified.</p>
          <p className="mt-4 max-w-sm text-[12px] leading-relaxed text-[#8A94A6]">You are in the waiting room. The host controls who joins — exactly like Google Meet / Teams. This window will switch to the class automatically once you are admitted.</p>
        </div>
      </CenterCard>
    );
  }

  if (s.phase === "connecting") {
    return <CenterCard><div className="flex items-center justify-center gap-3 py-10 text-[#4A5466]"><Loader2 className="h-5 w-5 animate-spin text-[#273FA8]" /> Connecting to the classroom…</div></CenterCard>;
  }

  if (s.phase === "prejoin" || (s.phase === "loading" && info?.status === "Live")) {
    return <PreJoin info={info} s={s} defaultName={me?.name} />;
  }

  if (s.phase === "ended") {
    return (
      <CenterCard>
        <div className="flex flex-col items-center py-2 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#E8EAF6] text-[#273FA8]"><PhoneOff className="h-6 w-6" /></span>
          <h1 className="mt-4 text-lg font-bold text-[#101729]">{s.leftSelf ? "You left the class" : "This live class has ended"}</h1>
          <p className="mt-1 text-[13px] text-[#4A5466]">{info?.title} · {info?.subject}</p>
          <button onClick={() => location.reload()} className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#DCE1EC] bg-white px-4 py-2 text-[13px] font-semibold text-[#101729] shadow-sm">Rejoin</button>
        </div>
      </CenterCard>
    );
  }

  return <InRoom info={info} s={s} tick={tick} code={code} />;
}

/* ---------------- pre-join ---------------- */
function PreJoin({ info, s, defaultName }: { info: any; s: any; defaultName?: string }) {
  const [name, setName] = React.useState(defaultName || "");
  // /api/auth/me can resolve after this screen mounts — backfill the known name
  React.useEffect(() => { if (defaultName && !name.trim()) setName(defaultName); }, [defaultName]); // eslint-disable-line react-hooks/exhaustive-deps
  const [title, setTitle] = React.useState("Student");
  const [mic, setMic] = React.useState(true);
  const [cam, setCam] = React.useState(true);
  const [preview, setPreview] = React.useState<MediaStream | null>(null);
  const previewRef = React.useRef<HTMLVideoElement>(null);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return; }
        stream.getAudioTracks().forEach(t => { t.enabled = mic; });
        stream.getVideoTracks().forEach(t => { t.enabled = cam; });
        setPreview(stream);
      } catch {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (cancelled) { audioOnly.getTracks().forEach(t => t.stop()); return; }
          setPreview(audioOnly); setCam(false);
        } catch { setPreview(null); setMic(false); setCam(false); }
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    if (previewRef.current && preview) { previewRef.current.srcObject = preview; previewRef.current.play().catch(() => { }); }
  }, [preview]);
  React.useEffect(() => {
    preview?.getAudioTracks().forEach(t => { t.enabled = mic; });
    preview?.getVideoTracks().forEach(t => { t.enabled = cam; });
  }, [mic, cam, preview]);

  const join = () => {
    if (!name.trim()) return;
    preview?.getAudioTracks().forEach(t => { t.enabled = mic; });
    preview?.getVideoTracks().forEach(t => { t.enabled = cam; });
    s.actions.ask(name.trim(), title, mic && !!preview?.getAudioTracks().length, cam && !!preview?.getVideoTracks().length);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#0E1428] via-[#131A33] to-[#0A0E1E] px-4 py-8">
      <div className="grid w-full max-w-4xl gap-6 lg:grid-cols-[1.25fr_1fr]">
        <div className="flex min-h-[300px] flex-col overflow-hidden rounded-3xl bg-[#0B0F1C] ring-1 ring-white/10">
          {preview ? (
            <video ref={previewRef} playsInline muted className="h-full w-full flex-1 object-cover" />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
              <Avatar name={name || "?"} size={84} />
              <p className="max-w-xs px-6 text-[12.5px] leading-relaxed text-white/70">Camera and microphone are unavailable in this browser context — you can still join, chat, vote in polls and answer quizzes.</p>
            </div>
          )}
          <div className="flex items-center justify-center gap-3 bg-black/40 px-4 py-3">
            <Toggle on={mic && !!preview?.getAudioTracks().length} onClick={() => setMic(!mic)} On={Mic} Off={MicOff} label="Microphone" />
            <Toggle on={cam && !!preview?.getVideoTracks().length} onClick={() => setCam(!cam)} On={VideoIcon} Off={VideoOff} label="Camera" />
          </div>
        </div>
        <div className="flex flex-col rounded-3xl bg-white p-6 shadow-2xl">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-[#273FA8]"><Radio className="h-3.5 w-3.5" /> Live class ready</div>
          <h1 className="mt-1 text-xl font-bold leading-snug text-[#101729]">{info?.title}</h1>
          <p className="mt-1 text-[12.5px] text-[#4A5466]">{info?.subject} · hosted by {info?.host} ({info?.host_role})</p>
          {info?.audience ? <p className="mt-0.5 text-[11.5px] text-[#8A94A6]">Sent to {info.audience} students of the selected class sections</p> : null}

          <label className="mt-5 block text-[12px] font-bold text-[#4A5466]">Your name</label>
          <input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Aarav Sharma"
            className="mt-1.5 h-11 w-full rounded-xl border border-[#DCE1EC] bg-white px-3.5 text-[14px] font-medium text-[#101729] shadow-sm outline-none focus:border-[#273FA8]" />
          <label className="mt-3.5 block text-[12px] font-bold text-[#4A5466]">Joining as</label>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {ROLE_HINTS.map(r => (
              <button key={r} onClick={() => setTitle(r)}
                className={cn("rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-colors",
                  title === r ? "bg-[#273FA8] text-white shadow" : "bg-[#F1F4F9] text-[#4A5466] hover:bg-[#E7EAF4]")}>{r}</button>
            ))}
          </div>
          <div className="mt-auto pt-6">
            <button onClick={join} disabled={!name.trim()}
              className={cn("flex h-12 w-full items-center justify-center gap-2 rounded-full text-[14px] font-bold text-white shadow-lg transition-all",
                name.trim() ? "bg-[#273FA8] hover:bg-[#1D3390]" : "cursor-not-allowed bg-[#B9C0CF]")}>
              <LogIn className="h-4 w-4" /> Ask to join
            </button>
            <p className="mt-2.5 text-center text-[11px] leading-relaxed text-[#8A94A6]">Anyone with this link can ask to join. The host sees every request and admits participants — the host keeps full control of the class.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Toggle({ on, onClick, On, Off, label }: { on: boolean; onClick: () => void; On: any; Off: any; label: string }) {
  return (
    <button onClick={onClick} aria-label={`${on ? "Turn off" : "Turn on"} ${label}`} aria-pressed={on}
      className={cn("flex h-12 w-12 items-center justify-center rounded-full transition-all",
        on ? "bg-white/15 text-white hover:bg-white/25" : "bg-[#C93A32] text-white hover:bg-[#B2312B]")}>
      {on ? <On className="h-5 w-5" /> : <Off className="h-5 w-5" />}
    </button>
  );
}

/* ---------------- in-room ---------------- */
function InRoom({ info, s, tick, code }: { info: any; s: any; tick: number; code: string }) {
  const [panel, setPanel] = React.useState<"none" | "people" | "chat" | "activities">("none");
  const [unread, setUnread] = React.useState(0);
  const [copied, setCopied] = React.useState(false);
  const [elapsed, setElapsed] = React.useState(0);
  const [elapsedOn, setElapsedOn] = React.useState(Date.now());
  const chatRef = React.useRef<HTMLDivElement>(null);
  const [lastNotice, setLastNotice] = React.useState<string | null>(null);
  void tick;

  React.useEffect(() => { setElapsedOn(Date.now()); setElapsed(0); }, []);
  React.useEffect(() => { setElapsed(Math.floor((Date.now() - elapsedOn) / 1000)); }, [tick]);

  React.useEffect(() => {
    if (s.notice && s.notice.text !== lastNotice) {
      setLastNotice(s.notice.text);
      setUnread(u => (panel === "chat" ? u : u)); // notice handled below
      const t = setTimeout(() => { s.setNotice(null); setLastNotice(null); }, 4200);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.notice]);

  React.useEffect(() => {
    if (panel === "chat") setUnread(0);
  }, [panel]);
  React.useEffect(() => {
    if (panel === "chat" && chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [s.chat.length, panel]);
  React.useEffect(() => {
    if (panel !== "chat" && s.chat.length && s.chat[s.chat.length - 1]?.sender !== s.me?.name) setUnread(u => u + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.chat.length]);

  const sharingPeer = s.peers.find((p: PeerInfo) => p.state?.sharing);
  const selfSharing = s.sharing;
  const selfScreen = s.remote.get(s.me?.pid)?.screen ?? null;
  const screenOf = selfSharing ? selfScreen : (sharingPeer ? (s.remote.get(sharingPeer.pid)?.screen ?? null) : null);
  const presenterLabel = selfSharing ? `${s.me?.name} (you)` : sharingPeer?.name || "Someone";

  const tiles: { key: string; name: string; stream: MediaStream | null; camOn: boolean; micOn: boolean; host?: boolean; hand?: boolean; self?: boolean; net?: string; title?: string | null }[] = [
    {
      key: "self", name: s.me?.name || "You", stream: s.localStream, camOn: s.camOn, micOn: s.micOn,
      host: s.isHost, hand: s.handUp, self: true, title: s.isHost ? "Host" : (s.me?.title || null),
    },
    ...s.peers.map((p: PeerInfo) => ({
      key: `p${p.pid}`, name: p.name, stream: s.remote.get(p.pid)?.stream ?? null,
      camOn: !!p.state?.cam, micOn: !!p.state?.mic, host: p.role === "host", hand: !!p.state?.hand,
      net: s.peerNet[p.pid], title: p.role === "host" ? "Host" : p.title,
    })),
  ];
  const gridCols = tiles.length <= 1 ? "grid-cols-1" : tiles.length <= 4 ? "grid-cols-2" : tiles.length <= 9 ? "grid-cols-3" : "grid-cols-4";
  const inCall = tiles.length;
  const waiting = s.lobby.length;

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(`${location.origin}/live/${code}`); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { }
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-gradient-to-b from-[#0E1428] via-[#111834] to-[#0A0E1E] text-white">
      {/* top bar */}
      <header className="flex shrink-0 items-center gap-3 border-b border-white/10 px-4 py-2.5">
        <span className="flex items-center gap-2 rounded-full bg-[#C93A32]/15 px-3 py-1 text-[11.5px] font-bold text-[#FF8A84]">
          <span className="relative flex h-2 w-2"><span className="absolute h-2 w-2 animate-ping rounded-full bg-[#FF8A84]" /><span className="h-2 w-2 rounded-full bg-[#C93A32]" /></span>
          LIVE
        </span>
        <div className="min-w-0">
          <div className="truncate text-[14px] font-bold leading-tight">{info?.title}</div>
          <div className="truncate text-[11.5px] text-white/60">{info?.subject} · {inCall} in call{waiting ? ` · ${waiting} waiting` : ""}</div>
        </div>
        <div className="mx-2 hidden items-center gap-1.5 rounded-full bg-white/8 px-3 py-1 text-[12px] font-semibold text-white/80 sm:flex">
          <Clock className="h-3.5 w-3.5" /> {String(Math.floor(elapsed / 60)).padStart(2, "0")}:{String(elapsed % 60).padStart(2, "0")}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={copyLink} className="hidden items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-[12px] font-semibold text-white/85 transition-colors hover:bg-white/20 md:flex">
            {copied ? <Check className="h-4 w-4 text-[#5EC16A]" /> : <Copy className="h-4 w-4" />} {copied ? "Link copied" : "Copy class link"}
          </button>
          {s.isHost ? (
            <button onClick={() => { if (confirm("End this class for everyone?")) s.actions.endMeeting(); }}
              className="flex items-center gap-2 rounded-full bg-[#C93A32] px-4 py-2 text-[12.5px] font-bold text-white shadow-lg transition-all hover:bg-[#B2312B]">
              <Square className="h-3.5 w-3.5 fill-current" /> End
            </button>
          ) : (
            <button onClick={() => s.actions.leave()}
              className="flex items-center gap-2 rounded-full border border-[#C93A32]/60 px-4 py-2 text-[12.5px] font-bold text-[#FF8A84] transition-colors hover:bg-[#C93A32]/15">
              <PhoneOff className="h-4 w-4" /> Leave
            </button>
          )}
        </div>
      </header>

      {/* stage + panel */}
      <div className="flex min-h-0 flex-1 gap-3 p-3">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {screenOf ? (
            <>
              <Presentation stream={screenOf} label={presenterLabel} />
              <div className={cn("grid shrink-0 gap-3", gridCols)} style={{ gridAutoRows: "minmax(88px, auto)" }}>
                {tiles.map(({ key, ...t }) => (
                  <div key={key} className="h-[88px]">
                    <div className="h-full [&>div]:h-full [&>div]:aspect-auto">
                      <VideoTile {...t} />
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className={cn("grid min-h-0 flex-1 content-center gap-3 overflow-y-auto", gridCols)}>
              {tiles.map(({ key, ...t }) => <VideoTile key={key} {...t} />)}
            </div>
          )}
        </div>

        {panel !== "none" && (
          <aside className="flex w-[340px] shrink-0 flex-col overflow-hidden rounded-2xl bg-white text-[#101729] shadow-2xl">
            <div className="flex shrink-0 items-center gap-1 border-b border-[#E2E7EE] px-3 py-2">
              {([["people", "People", Users], ["chat", "Chat", MessageSquare], ["activities", "Activities", Activity]] as const).map(([k, label, Icon]) => (
                <button key={k} onClick={() => setPanel(k as any)}
                  className={cn("relative flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-bold transition-colors",
                    panel === k ? "bg-[#E8EAF6] text-[#273FA8]" : "text-[#4A5466] hover:bg-[#F1F4F9]")}>
                  <Icon className="h-4 w-4" /> {label}
                  {k === "people" && s.isHost && waiting > 0 && <span className="ml-1 rounded-full bg-[#C93A32] px-1.5 text-[10px] font-bold text-white">{waiting}</span>}
                  {k === "chat" && unread > 0 && <span className="ml-1 rounded-full bg-[#273FA8] px-1.5 text-[10px] font-bold text-white">{unread}</span>}
                  {k === "activities" && (s.poll?.status === "open" || s.quiz?.status === "open") && <span className="ml-1 rounded-full bg-[#C9822E] px-1.5 text-[10px] font-bold text-white">!</span>}
                </button>
              ))}
              <button onClick={() => setPanel("none")} aria-label="Close panel" className="ml-auto rounded-full p-1.5 text-[#8A94A6] hover:bg-[#F1F4F9]"><X className="h-4 w-4" /></button>
            </div>
            {panel === "people" && <PeoplePanel s={s} />}
            {panel === "chat" && <ChatPanel s={s} chatRef={chatRef} />}
            {panel === "activities" && <ActivitiesPanel s={s} />}
          </aside>
        )}
      </div>

      {/* control bar */}
      <footer className="flex shrink-0 items-center justify-center gap-2 px-4 pb-4">
        <div className="flex items-center gap-1.5 rounded-full bg-[#151B36]/95 px-2.5 py-2 shadow-2xl ring-1 ring-white/10 backdrop-blur">
          <Toggle on={s.micOn} onClick={() => s.actions.setMic(!s.micOn)} On={Mic} Off={MicOff} label="Microphone" />
          <Toggle on={s.camOn} onClick={() => s.actions.setCam(!s.camOn)} On={VideoIcon} Off={VideoOff} label="Camera" />
          {s.isHost && (
            <button onClick={() => s.actions.toggleShare()} aria-pressed={s.sharing}
              className={cn("flex h-12 items-center gap-2 rounded-full px-4 text-[12.5px] font-bold transition-all",
                s.sharing ? "bg-[#5EC16A] text-[#0C2A16] hover:bg-[#4FB35B]" : "text-white/85 hover:bg-white/15")}>
              <PresentationIcon className="h-5 w-5" /> {s.sharing ? "Stop presenting" : "Present screen"}
            </button>
          )}
          {!s.isHost && (
            <button onClick={() => s.actions.raiseHand(!s.handUp)} aria-pressed={s.handUp}
              className={cn("flex h-12 w-12 items-center justify-center rounded-full transition-all",
                s.handUp ? "bg-[#FFC24B] text-[#7A5A00] hover:bg-[#F5B53F]" : "text-white/85 hover:bg-white/15")}>
              <Hand className="h-5 w-5" />
            </button>
          )}
          <span className="mx-1 h-8 w-px bg-white/15" />
          <PanelTab icon={Users} active={panel === "people"} badge={s.isHost ? waiting : 0} onClick={() => setPanel(panel === "people" ? "none" : "people")} label="People" />
          <PanelTab icon={MessageSquare} active={panel === "chat"} badge={unread} onClick={() => setPanel(panel === "chat" ? "none" : "chat")} label="Chat" />
          <PanelTab icon={Activity} active={panel === "activities"} badge={(s.poll?.status === "open" || s.quiz?.status === "open") ? 1 : 0} onClick={() => setPanel(panel === "activities" ? "none" : "activities")} label="Activities" />
        </div>
      </footer>

      {/* toast */}
      {s.notice && (
        <div className="pointer-events-none fixed bottom-24 left-1/2 z-50 -translate-x-1/2">
          <div className={cn("flex items-center gap-2 rounded-full px-4 py-2.5 text-[12.5px] font-semibold text-white shadow-2xl",
            s.notice.kind === "warn" ? "bg-[#C93A32]" : "bg-[#151B36]/95 ring-1 ring-white/10")}>
            {s.notice.kind === "warn" ? <AlertTriangle className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />} {s.notice.text}
          </div>
        </div>
      )}
    </div>
  );
}

function PanelTab({ icon: Icon, active, badge, onClick, label }: { icon: any; active: boolean; badge: number; onClick: () => void; label: string }) {
  return (
    <button onClick={onClick} aria-label={label} aria-pressed={active}
      className={cn("relative flex h-12 w-12 items-center justify-center rounded-full transition-all", active ? "bg-white/25 text-white" : "text-white/85 hover:bg-white/15")}>
      <Icon className="h-5 w-5" />
      {badge > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#C93A32] px-1 text-[9.5px] font-bold text-white">{badge > 9 ? "9+" : badge}</span>}
    </button>
  );
}

/* ---------------- people ---------------- */
function PeoplePanel({ s }: { s: any }) {
  return (
    <div className="lx-scroll flex-1 overflow-y-auto">
      {s.isHost && (
        <section className="border-b border-[#E2E7EE] px-4 py-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wide text-[#C9822E]">Asking to join ({s.lobby.length})</span>
            {s.lobby.length > 1 && (
              <button onClick={() => s.actions.admitAll()} className="rounded-full bg-[#273FA8] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#1D3390]">Admit all</button>
            )}
          </div>
          {s.lobby.length === 0 && <p className="mt-2 text-[12px] text-[#8A94A6]">No one is waiting. Join requests appear here.</p>}
          {s.lobby.map((p: PeerInfo) => (
            <div key={p.pid} className="mt-2.5 flex items-center gap-2.5 rounded-xl border border-[#E2E7EE] bg-[#FBFCFE] p-2.5">
              <Avatar name={p.name} size={34} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-bold text-[#101729]">{p.name}</div>
                <div className="text-[11px] text-[#8A94A6]">{p.title || "Guest"} · wants to join</div>
              </div>
              <button onClick={() => s.actions.deny(p.pid)} className="rounded-full border border-[#E2E7EE] p-2 text-[#8A94A6] hover:bg-[#F1F4F9] hover:text-[#C93A32]" title="Deny"><X className="h-4 w-4" /></button>
              <button onClick={() => s.actions.admit(p.pid)} className="rounded-full bg-[#273FA8] px-3.5 py-2 text-[11.5px] font-bold text-white hover:bg-[#1D3390]">Admit</button>
            </div>
          ))}
        </section>
      )}
      <section className="px-4 py-3">
        <span className="text-[11px] font-bold uppercase tracking-wide text-[#8A94A6]">In the call ({1 + s.peers.length})</span>
        <div className="mt-2.5 flex items-center gap-2.5 rounded-xl bg-[#F1F4F9] p-2.5">
          <Avatar name={s.me?.name || "?"} size={34} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-bold text-[#101729]">{s.me?.name} <span className="font-medium text-[#8A94A6]">(you)</span></div>
            <div className="text-[11px] text-[#8A94A6]">{s.isHost ? "Host · full control" : s.me?.title || "Guest"}</div>
          </div>
        </div>
        {s.peers.map((p: PeerInfo) => (
          <div key={p.pid} className="group mt-2 flex items-center gap-2.5 rounded-xl p-2.5 hover:bg-[#F1F4F9]">
            <Avatar name={p.name} size={34} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-bold text-[#101729]">
                {p.name} {p.role === "host" && <Crown className="mb-0.5 inline h-3.5 w-3.5 text-[#FFC24B]" />}
                {p.state?.hand && <Hand className="mb-0.5 ml-1 inline h-3.5 w-3.5 text-[#C9822E]" />}
              </div>
              <div className="text-[11px] text-[#8A94A6]">{p.role === "host" ? "Host" : p.title || "Guest"}</div>
            </div>
            <span className="flex items-center gap-1 text-[#8A94A6]">
              {p.state?.mic ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-[#C93A32]" />}
            </span>
            {s.isHost && (
              <span className="hidden items-center gap-1 group-hover:flex">
                <button onClick={() => s.actions.mutePeer(p.pid, !!p.state?.mic)} title={p.state?.mic ? "Mute this participant" : "Unmute this participant"}
                  className={cn("rounded-full border border-[#E2E7EE] p-1.5", p.state?.mic ? "text-[#4A5466] hover:bg-[#F1F4F9] hover:text-[#C93A32]" : "text-[#5EC16A] hover:bg-[#EAF7EC]")}>
                  {p.state?.mic ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                </button>
                <button onClick={() => { if (confirm(`Remove ${p.name} from the class?`)) s.actions.removePeer(p.pid); }} title="Remove from class"
                  className="rounded-full border border-[#E2E7EE] p-1.5 text-[#8A94A6] hover:bg-[#FDECEB] hover:text-[#C93A32]"><X className="h-3.5 w-3.5" /></button>
              </span>
            )}
          </div>
        ))}
        {s.isHost && s.peers.length > 0 && (
          <button onClick={() => s.actions.muteAll()} className="mt-3 w-full rounded-full border border-[#E2E7EE] py-2 text-[12px] font-bold text-[#4A5466] hover:bg-[#F1F4F9]">Mute everyone</button>
        )}
      </section>
    </div>
  );
}

/* ---------------- chat ---------------- */
function ChatPanel({ s, chatRef }: { s: any; chatRef: React.RefObject<HTMLDivElement | null> }) {
  const [text, setText] = React.useState("");
  const [asQuestion, setAsQuestion] = React.useState(false);
  const send = () => {
    if (!text.trim()) return;
    s.actions.sendChat(text.trim(), asQuestion);
    setText("");
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={chatRef} className="lx-scroll flex-1 space-y-2.5 overflow-y-auto p-4">
        {s.chat.length === 0 && <p className="py-8 text-center text-[12.5px] text-[#8A94A6]">Messages sent here are visible to everyone in the class.</p>}
        {s.chat.map((m: any, i: number) => (
          <div key={m.id ?? i} className={cn("rounded-2xl px-3.5 py-2.5", m.kind === "question" ? "border border-[#FFC24B]/60 bg-[#FFF9EC]" : m.fromHost ? "bg-[#E8EAF6]" : "bg-[#F1F4F9]")}>
            <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-[#273FA8]">
              {m.fromHost ? <Crown className="h-3 w-3 text-[#FFC24B]" /> : null}
              {m.sender}
              <span className="font-medium text-[#8A94A6]">· {m.fromHost ? "Host" : (m.title || m.role || "Guest")}</span>
              {m.kind === "question" && <span className="ml-auto flex items-center gap-1 rounded-full bg-[#FFC24B]/25 px-2 py-0.5 text-[10px] font-bold text-[#8A6400]"><HelpCircle className="h-3 w-3" /> Q&A</span>}
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-[#101729]">{m.text}</p>
          </div>
        ))}
      </div>
      <div className="shrink-0 border-t border-[#E2E7EE] p-3">
        <div className="flex gap-2">
          <input value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === "Enter") send(); }}
            placeholder={asQuestion ? "Ask the host a question…" : "Send a message to the class…"}
            className="h-10 min-w-0 flex-1 rounded-full border border-[#DCE1EC] bg-white px-4 text-[13px] text-[#101729] outline-none focus:border-[#273FA8]" />
          <button onClick={send} disabled={!text.trim()} aria-label="Send"
            className={cn("flex h-10 w-10 items-center justify-center rounded-full", text.trim() ? "bg-[#273FA8] text-white hover:bg-[#1D3390]" : "bg-[#E2E7EE] text-[#B9C0CF]")}>
            <Send className="h-4 w-4" />
          </button>
        </div>
        <label className="mt-2 flex w-fit cursor-pointer items-center gap-1.5 text-[11.5px] font-semibold text-[#4A5466]">
          <input type="checkbox" checked={asQuestion} onChange={e => setAsQuestion(e.target.checked)} className="h-3.5 w-3.5 accent-[#C9822E]" />
          Send as a raised question (Q&A)
        </label>
      </div>
    </div>
  );
}

/* ---------------- activities: polls + quizzes ---------------- */
function ActivitiesPanel({ s }: { s: any }) {
  return (
    <div className="lx-scroll flex-1 space-y-4 overflow-y-auto p-4">
      {/* active poll */}
      {s.poll && s.poll.status === "open" && <PollCard poll={s.poll} s={s} />}
      {s.poll && s.poll.status === "closed" && <PollResult poll={s.poll} fresh />}
      {/* active quiz */}
      {s.quiz && s.quiz.status === "open" && <QuizCard quiz={s.quiz} s={s} />}
      {s.quiz && s.quiz.status === "closed" && <QuizResult quiz={s.quiz} fresh />}

      {s.isHost && <HostForms s={s} />}

      {(s.pollHistory || []).map((p: any, i: number) => <PollResult key={`ph${p.id}${i}`} poll={p} />)}
      {(s.quizHistory || []).map((q: any, i: number) => <QuizResult key={`qh${q.id}${i}`} quiz={q} />)}

      {!s.poll && !s.quiz && !(s.pollHistory || []).length && !(s.quizHistory || []).length && !s.isHost && (
        <p className="py-8 text-center text-[12.5px] leading-relaxed text-[#8A94A6]">Polls and quizzes launched by the host appear here instantly. {s.isHost ? "" : "You vote here — results are shared live with the class."}</p>
      )}
    </div>
  );
}

function PollCard({ poll, s }: { poll: any; s: any }) {
  const voted = poll.myVote != null;
  return (
    <div className="rounded-2xl border border-[#DCE1EC] bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#273FA8]"><BarChart3 className="h-3.5 w-3.5" /> Live poll</span>
        {s.isHost && (
          <button onClick={() => s.actions.closePoll(poll.id)} className="rounded-full bg-[#273FA8] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#1D3390]">Close &amp; share results</button>
        )}
      </div>
      <p className="mt-2 text-[14px] font-bold leading-snug text-[#101729]">{poll.question}</p>
      <div className="mt-3 space-y-2">
        {poll.options.map((o: string, i: number) => {
          const chosen = poll.myVote === i;
          const tally = poll.counts || [];
          const pct = poll.total ? Math.round((tally[i] || 0) / poll.total * 100) : 0;
          return (
            <button key={i} disabled={voted || s.isHost} onClick={() => s.actions.vote(poll.id, i)}
              className={cn("relative flex w-full items-center justify-between overflow-hidden rounded-xl border px-3.5 py-2.5 text-left text-[13px] font-semibold transition-all",
                chosen ? "border-[#273FA8] bg-[#E8EAF6] text-[#1D3390]" : "border-[#DCE1EC] bg-white text-[#101729]",
                !voted && !s.isHost && "hover:border-[#B9C8EA]")}>
              {s.isHost && poll.total ? (
                <span className="absolute inset-y-0 left-0 bg-[#E8EAF6]" style={{ width: `${pct}%` }} />
              ) : null}
              <span className="relative flex items-center gap-2">
                {chosen && <Check className="h-4 w-4 text-[#273FA8]" />}
                {o}
              </span>
              <span className="relative text-[11.5px] font-bold text-[#8A94A6]">
                {s.isHost && poll.total ? `${tally[i] || 0} · ${pct}%` : voted ? "Your vote" : ""}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2.5 text-[11.5px] text-[#8A94A6]">{voted ? "You voted — waiting for the host to close the poll." : s.isHost ? `${poll.total || 0} vote(s) so far` : "Pick an option — one vote each."}</p>
    </div>
  );
}

function PollResult({ poll, fresh }: { poll: any; fresh?: boolean }) {
  const total = poll.total || poll.counts?.reduce((a: number, b: number) => a + b, 0) || 0;
  return (
    <div className={cn("rounded-2xl border p-4", fresh ? "border-[#273FA8]/40 bg-[#F6F8FF]" : "border-[#E2E7EE] bg-[#FBFCFE]")}>
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#8A94A6]">Poll result</span>
        <span className="text-[11px] font-bold text-[#8A94A6]">{total} vote{total === 1 ? "" : "s"}</span>
      </div>
      <p className="mt-2 text-[13.5px] font-bold leading-snug text-[#101729]">{poll.question}</p>
      <div className="mt-3 space-y-2">
        {(poll.options || []).map((o: string, i: number) => {
          const c = poll.counts?.[i] || 0;
          const pct = total ? Math.round(c / total * 100) : 0;
          const best = Math.max(...(poll.counts || [0]));
          return (
            <div key={i}>
              <div className="flex items-center justify-between text-[12px] font-semibold text-[#101729]">
                <span>{o}</span><span>{c} · {pct}%</span>
              </div>
              <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-[#EAEef5]">
                <div className={cn("h-full rounded-full", c === best && c > 0 ? "bg-[#273FA8]" : "bg-[#9FB0D8]")} style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function QuizCard({ quiz, s }: { quiz: any; s: any }) {
  const [left, setLeft] = React.useState(Math.max(0, Math.round(((quiz.endsAt || 0) - Date.now()) / 1000)));
  React.useEffect(() => {
    if (quiz.status !== "open") return;
    const t = setInterval(() => setLeft(Math.max(0, Math.round(((quiz.endsAt || 0) - Date.now()) / 1000))), 500);
    return () => clearInterval(t);
  }, [quiz.status, quiz.endsAt]);
  const answered = quiz.myAnswer != null;
  return (
    <div className="rounded-2xl border border-[#C9822E]/50 bg-[#FFFBF2] p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#C9822E]"><Sparkles className="h-3.5 w-3.5" /> Quick quiz</span>
        <span className={cn("rounded-full px-2.5 py-1 text-[11.5px] font-bold", left <= 5 ? "bg-[#C93A32]/10 text-[#C93A32]" : "bg-[#C9822E]/10 text-[#C9822E]")}>
          {String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}
        </span>
      </div>
      <p className="mt-2 text-[14px] font-bold leading-snug text-[#101729]">{quiz.question}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {quiz.options.map((o: string, i: number) => {
          const chosen = quiz.myAnswer === i;
          return (
            <button key={i} disabled={answered || s.isHost} onClick={() => s.actions.answerQuiz(quiz.id, i)}
              className={cn("rounded-xl border px-3 py-2.5 text-left text-[13px] font-semibold transition-all",
                chosen ? "border-[#C9822E] bg-[#C9822E]/10 text-[#8A6400]" : "border-[#E2E7EE] bg-white text-[#101729] hover:border-[#FFC24B]",
                !answered && !s.isHost && "cursor-pointer")}>
              <span className="mr-1.5 font-bold text-[#8A94A6]">{String.fromCharCode(65 + i)}.</span>{o}
            </button>
          );
        })}
      </div>
      <p className="mt-2.5 text-[11.5px] text-[#8A94A6]">
        {s.isHost ? `${quiz.answeredCount || 0} answered · close any time` : answered ? "Answer locked — the host will reveal the correct answer." : "Pick your answer — one attempt, before the timer ends."}
      </p>
      {s.isHost && (
        <button onClick={() => s.actions.closeQuiz(quiz.id)} className="mt-2.5 w-full rounded-full bg-[#C9822E] py-2 text-[12px] font-bold text-white hover:bg-[#B7741F]">Close &amp; reveal answer</button>
      )}
    </div>
  );
}

function QuizResult({ quiz, fresh }: { quiz: any; fresh?: boolean }) {
  const correct = quiz.correct;
  const answers = quiz.answers || [];
  const right = answers.filter((a: any) => a.correct).length;
  return (
    <div className={cn("rounded-2xl border p-4", fresh ? "border-[#C9822E]/40 bg-[#FFFBF2]" : "border-[#E2E7EE] bg-[#FBFCFE]")}>
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#8A94A6]">Quiz result</span>
        <span className="text-[11px] font-bold text-[#8A94A6]">{right}/{answers.length} correct</span>
      </div>
      <p className="mt-2 text-[13.5px] font-bold leading-snug text-[#101729]">{quiz.question}</p>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {(quiz.options || []).map((o: string, i: number) => (
          <span key={i} className={cn("rounded-full px-3 py-1 text-[12px] font-semibold",
            i === correct ? "bg-[#5EC16A]/15 text-[#1C7A3C] ring-1 ring-[#5EC16A]/50" : "bg-[#F1F4F9] text-[#4A5466]")}>
            {String.fromCharCode(65 + i)}. {o}{i === correct ? " ✓" : ""}
          </span>
        ))}
      </div>
      {answers.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {answers.map((a: any, i: number) => (
            <div key={i} className="flex items-center justify-between rounded-lg bg-white px-3 py-1.5 text-[12px]">
              <span className="font-semibold text-[#101729]">{a.name}</span>
              <span className="flex items-center gap-1.5">
                <span className="text-[#8A94A6]">{String.fromCharCode(65 + a.choice)}</span>
                {a.correct ? <Check className="h-3.5 w-3.5 text-[#1C7A3C]" /> : <X className="h-3.5 w-3.5 text-[#C93A32]" />}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function HostForms({ s }: { s: any }) {
  const [mode, setMode] = React.useState<"none" | "poll" | "quiz">("none");
  const [q, setQ] = React.useState("");
  const [opts, setOpts] = React.useState(["", ""]);
  const [answerIdx, setAnswerIdx] = React.useState(0);
  const [secs, setSecs] = React.useState(45);
  const reset = () => { setQ(""); setOpts(["", ""]); setAnswerIdx(0); setSecs(45); setMode("none"); };

  const launchPoll = () => {
    const clean = opts.map(o => o.trim()).filter(Boolean);
    if (!q.trim() || clean.length < 2) return;
    s.actions.createPoll(q.trim(), clean); reset();
  };
  const launchQuiz = () => {
    const clean = opts.map(o => o.trim()).filter(Boolean);
    if (!q.trim() || clean.length < 2 || answerIdx >= clean.length) return;
    s.actions.createQuiz(q.trim(), clean, answerIdx, secs); reset();
  };

  return (
    <div className="rounded-2xl border border-dashed border-[#B9C8EA] bg-[#F6F8FF] p-4">
      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#273FA8]">
        <ChevronRight className="h-3.5 w-3.5" /> Host tools
      </div>
      {mode === "none" && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={() => setMode("poll")} className="rounded-full bg-[#273FA8] px-4 py-2 text-[12px] font-bold text-white hover:bg-[#1D3390]">Raise a poll</button>
          <button onClick={() => setMode("quiz")} className="rounded-full bg-[#C9822E] px-4 py-2 text-[12px] font-bold text-white hover:bg-[#B7741F]">Start a quiz</button>
        </div>
      )}
      {mode !== "none" && (
        <div className="mt-3 space-y-2.5">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={mode === "poll" ? "Poll question…" : "Quiz question…"}
            className="h-10 w-full rounded-xl border border-[#DCE1EC] bg-white px-3.5 text-[13px] font-medium text-[#101729] outline-none focus:border-[#273FA8]" />
          {opts.map((o, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-5 text-center text-[12px] font-bold text-[#8A94A6]">{String.fromCharCode(65 + i)}</span>
              <input value={o} onChange={e => setOpts(opts.map((x, j) => j === i ? e.target.value : x))} placeholder={`Option ${i + 1}`}
                className="h-9 min-w-0 flex-1 rounded-lg border border-[#DCE1EC] bg-white px-3 text-[12.5px] text-[#101729] outline-none focus:border-[#273FA8]" />
              {mode === "quiz" && (
                <label className="flex cursor-pointer items-center gap-1 text-[11px] font-bold text-[#8A94A6]">
                  <input type="radio" checked={answerIdx === i} onChange={() => setAnswerIdx(i)} className="h-3.5 w-3.5 accent-[#1C7A3C]" /> correct
                </label>
              )}
              {opts.length > 2 && (
                <button onClick={() => setOpts(opts.filter((_, j) => j !== i))} className="rounded-full p-1 text-[#8A94A6] hover:text-[#C93A32]"><X className="h-3.5 w-3.5" /></button>
              )}
            </div>
          ))}
          {opts.length < 6 && (
            <button onClick={() => setOpts([...opts, ""])} className="text-[12px] font-bold text-[#273FA8] hover:underline">+ Add option</button>
          )}
          {mode === "quiz" && (
            <label className="flex items-center gap-2 text-[12px] font-semibold text-[#4A5466]">
              Timer:
              <input type="number" min={10} max={180} value={secs} onChange={e => setSecs(Math.max(10, Math.min(180, +e.target.value || 45)))}
                className="h-8 w-16 rounded-lg border border-[#DCE1EC] px-2 text-[12px] outline-none" /> seconds
            </label>
          )}
          <div className="flex gap-2 pt-1">
            <button onClick={reset} className="rounded-full border border-[#DCE1EC] px-4 py-2 text-[12px] font-bold text-[#4A5466] hover:bg-white">Cancel</button>
            <button onClick={mode === "poll" ? launchPoll : launchQuiz} disabled={!q.trim() || opts.filter(o => o.trim()).length < 2}
              className={cn("rounded-full px-4 py-2 text-[12px] font-bold text-white",
                mode === "poll" ? "bg-[#273FA8] hover:bg-[#1D3390]" : "bg-[#C9822E] hover:bg-[#B7741F]",
                (!q.trim() || opts.filter(o => o.trim()).length < 2) && "opacity-50")}>
              {mode === "poll" ? "Launch poll" : "Launch quiz"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
