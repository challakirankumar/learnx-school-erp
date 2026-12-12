"use client";
// LiveClassroom — the full-room experience at /live/<code>: pre-join device
// check, waiting room, the live room (stage + side panels + control bar),
// and the terminal states (ended / denied / removed / left). Hosts get their
// powers in the panels and the top bar; everyone else just gets the class.

import * as React from "react";
import {
  Mic, MicOff, Video as VideoIcon, VideoOff, Hand, MessageSquare, Users, HelpCircle,
  BarChart3, Brain, MonitorUp, PhoneOff, Link2, Check, Loader2, Lock, Radio, Wifi, WifiOff,
  Clock, ShieldCheck, ArrowLeft, Crown,
} from "lucide-react";
import { useLiveClassroom } from "./use-live";
import { Stage } from "./stage";
import { PeoplePanel, ChatPanel, QAPanel, PollsPanel, QuizPanel, type PanelKey } from "./panels";

const ctrlBtn = "flex h-11 w-11 items-center justify-center rounded-full transition-colors";
const ctrlBtnIdle = `${ctrlBtn} bg-white/10 text-white hover:bg-white/20`;
const ctrlBtnOn = `${ctrlBtn} bg-[#3048B8] text-white hover:bg-[#273FA8]`;
const ctrlBtnWarn = `${ctrlBtn} bg-[#FFC857] text-[#231A00] hover:bg-[#E6B44A]`;
const ctrlBtnDanger = `${ctrlBtn} bg-[#C93A32] text-white hover:bg-[#A32E28]`;

function useElapsed(startedAt?: string | null) {
  const [, tick] = React.useState(0);
  React.useEffect(() => {
    const t = setInterval(() => tick(x => x + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  if (!startedAt) return null;
  const mins = Math.max(0, Math.round((Date.now() - new Date(startedAt).getTime()) / 60000));
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

export function LiveClassroom({ code }: { code: string }) {
  const L = useLiveClassroom(code);
  const [panel, setPanel] = React.useState<PanelKey | null>(null);
  const [toast, setToast] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [confirmEnd, setConfirmEnd] = React.useState(false);
  const [guestName, setGuestName] = React.useState("");
  const [joining, setJoining] = React.useState(false);
  const [joinErr, setJoinErr] = React.useState("");
  const [mediaReady, setMediaReady] = React.useState<boolean | null>(null);
  const elapsed = useElapsed(L.room?.started_at);

  // panel auto-focus + toasts from the hook's notices
  React.useEffect(() => {
    if (!L.notice) return;
    if (L.notice.panel && L.notice.at > Date.now() - 4000) setPanel(L.notice.panel);
    setToast(L.notice.text);
    const t = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(t);
  }, [L.notice?.at]);

  // pre-join device check (permission prompt appears once, like Meet)
  React.useEffect(() => {
    if (L.phase === "prejoin") void L.startMedia();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [L.phase]);

  // test/E2E window hook — real peer + phase state for verification scripts
  React.useEffect(() => {
    if (typeof window !== "undefined") {
      (window as any).__liveRoom = {
        code, phase: L.phase, peerStates: L.peerStates, presenting: L.presenting,
        parts: L.parts.length, waiting: L.waitingList.length, streamKeys: Object.keys(L.streams),
        streamStatus: L.streamStatus, msgs: L.msgs.length, quizPhase: L.quiz.current ? `q${L.quiz.current.idx}` : (L.quiz.results ? `r${L.quiz.results.idx}` : (L.quiz.final ? "final" : "idle")),
        pcs: (L.debugPeers ? L.debugPeers() : []),
      };
    }
  });

  const meHost = !!L.me?.host;
  const joinLink = typeof window !== "undefined" ? `${window.location.origin}/live/${code}` : `/live/${code}`;

  /* ---------- terminal + pre-join states ---------- */
  if (L.phase === "loading") {
    return <Shell><Center><Loader2 className="h-6 w-6 animate-spin text-[#8AB4FF]" /><div className="text-[13px] text-slate-400">Opening the classroom…</div></Center></Shell>;
  }
  if (L.phase === "missing") {
    return <Shell><Center>
      <Radio className="h-8 w-8 text-slate-500" />
      <div className="text-[16px] font-semibold text-white">No class found for this link</div>
      <div className="max-w-sm text-center text-[13px] text-slate-400">Double-check the link the host shared — room codes look like <span className="font-mono text-slate-300">/live/K7QMXD</span>.</div>
      <a href="/" className="mt-3 rounded-lg bg-[#3048B8] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#273FA8]">Back to LearnX</a>
    </Center></Shell>;
  }
  if (L.phase === "denied" || L.phase === "removed" || L.phase === "ended" || L.phase === "left") {
    const isEnd = L.phase === "ended";
    const isLeft = L.phase === "left";
    const map = {
      denied: { title: "The host denied your request", body: "You were not admitted to this class. If you think this is a mistake, contact your teacher.", tone: "#FF8A80" },
      removed: { title: "The host removed you from the class", body: "You can no longer participate in this session.", tone: "#FF8A80" },
      ended: { title: "This class has ended", body: isEnd ? "The host ended the class for everyone. Thanks for joining!" : "", tone: "#8AB4FF" },
      left: { title: "You left the class", body: "You can rejoin any time while the class is running.", tone: "#8AB4FF" },
    } as any;
    const m = map[L.phase as keyof typeof map] || map.ended;
    return <Shell><Center>
      <div className="flex h-12 w-12 items-center justify-center rounded-full" style={{ background: `${m.tone}22` }}>
        {isEnd ? <Clock className="h-6 w-6" style={{ color: m.tone }} /> : isLeft ? <ArrowLeft className="h-6 w-6" style={{ color: m.tone }} /> : <ShieldCheck className="h-6 w-6" style={{ color: m.tone }} />}
      </div>
      <div className="text-[17px] font-semibold text-white">{m.title}</div>
      <div className="max-w-sm text-center text-[13px] leading-relaxed text-slate-400">
        {m.body}{L.room ? ` ${L.room.title}` : ""}
        {isEnd && elapsed ? <span className="mt-1 block text-slate-500">Duration {elapsed} · code {code}</span> : null}
      </div>
      <div className="mt-3 flex gap-2">
        {isLeft && <button className="rounded-lg bg-[#3048B8] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#273FA8]"
          onClick={() => { window.location.reload(); }}>Rejoin</button>}
        <a href="/" className="rounded-lg border border-white/20 px-4 py-2 text-[13px] font-semibold text-slate-200 hover:bg-white/10">Back to LearnX</a>
      </div>
    </Center></Shell>;
  }

  if (L.phase === "waiting") {
    return <Shell>
      <Center>
        <div className="w-full max-w-md rounded-2xl bg-white/5 p-6 ring-1 ring-white/10">
          <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-[#FFC857]">
            <Loader2 className="h-4 w-4 animate-spin" /> Waiting room
          </div>
          <div className="mt-2 text-[18px] font-semibold text-white">{L.room?.title}</div>
          <div className="text-[12.5px] text-slate-400">{L.room?.host_name} · {L.room?.grade || "Class"}{L.room?.subject ? ` · ${L.room.subject}` : ""}</div>
          <div className="mt-4 rounded-xl bg-[#0C142B] p-3 text-center text-[13px] leading-relaxed text-slate-300">
            Asking to be let in as <span className="font-semibold text-white">{L.me?.name}</span>…<br />
            <span className="text-[12px] text-slate-500">The host sees your name and admits you — this screen flips automatically.</span>
          </div>
          {L.streamStatus === "offline" && <div className="mt-3 flex items-center justify-center gap-1.5 text-[12px] text-[#FF8A80]"><WifiOff className="h-3.5 w-3.5" /> Reconnecting…</div>}
          <button className="mt-4 w-full rounded-lg border border-white/20 px-4 py-2 text-[13px] font-semibold text-slate-200 hover:bg-white/10" onClick={() => window.location.reload()}>
            Cancel and re-ask later
          </button>
        </div>
      </Center>
    </Shell>;
  }

  if (L.phase === "prejoin") {
    const isAuthed = typeof window !== "undefined" && !!localStorage.getItem("learnx_token");
    const guestLocked = !isAuthed && (L.room?.locked || false);
    const doJoin = async () => {
      setJoining(true); setJoinErr("");
      const name = guestName.trim();
      if (!isAuthed && name.length < 2) { setJoinErr("Enter your name so the host can identify you"); setJoining(false); return; }
      const out = await L.doJoin(isAuthed ? undefined : name);
      setJoining(false);
      if (!out.ok) setJoinErr(out.error || "Could not join");
    };
    return <Shell>
      <Center>
        <div className="w-full max-w-[760px] overflow-hidden rounded-2xl bg-white/5 ring-1 ring-white/10">
          <div className="grid sm:grid-cols-[1fr_240px]">
            <div className="p-6">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[#8AB4FF]">
                <Radio className="h-3.5 w-3.5 text-[#5EC16A]" /> Live classroom
              </div>
              <div className="mt-1.5 text-[20px] font-bold leading-tight text-white">{L.room?.title}</div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-slate-400">
                <span className="font-semibold text-slate-200">{L.room?.host_name}</span> hosts
                {L.room?.grade && <span>· {L.room.grade}</span>}
                {L.room?.subject && <span>· {L.room.subject}</span>}
                <span>· code <span className="font-mono text-slate-300">{code}</span></span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {L.room?.waiting_room && <span className="rounded-full bg-[#FFC857]/15 px-2.5 py-1 text-[11px] font-medium text-[#FFC857]">Waiting room on — the host admits everyone</span>}
                {(L.room?.admitted ?? 0) > 0 && <span className="rounded-full bg-[#5EC16A]/15 px-2.5 py-1 text-[11px] font-medium text-[#5EC16A]">{L.room?.admitted} in class</span>}
                {(L.room?.waiting ?? 0) > 0 && <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-slate-300">{L.room?.waiting} waiting</span>}
                {guestLocked && <span className="rounded-full bg-[#C93A32]/15 px-2.5 py-1 text-[11px] font-medium text-[#FF8A80]"><Lock className="mr-1 inline h-3 w-3" />Host locked the room</span>}
              </div>

              <div className="mt-4">
                {isAuthed ? (
                  <div className="rounded-xl bg-[#0C142B] px-3 py-2.5 text-[13px] text-slate-300">
                    You&apos;ll join as <span className="font-semibold text-white">{L.me?.name || "your account"}</span>
                    <div className="text-[11.5px] text-slate-500">Signed in with your LearnX account — teachers and students skip typing a name.</div>
                  </div>
                ) : (
                  <input value={guestName} onChange={e => setGuestName(e.target.value)} maxLength={60}
                    className="w-full rounded-xl border border-white/15 bg-[#0C142B] px-3.5 py-2.5 text-[14px] text-white placeholder:text-slate-500 focus:border-[#3048B8] focus:outline-none"
                    placeholder="Your name (shown to the host)" />
                )}
              </div>

              <div className="mt-3 flex items-center gap-2 text-[12px] text-slate-400">
                <MicTogglePreview L={L} />
                <span>{L.mediaNote || "Camera and mic turn on when you join — you can toggle them any time."}</span>
              </div>

              {joinErr && <div className="mt-3 rounded-lg bg-[#C93A32]/15 px-3 py-2 text-[12.5px] text-[#FF8A80]">{joinErr}</div>}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button className="inline-flex items-center gap-2 rounded-lg bg-[#3048B8] px-5 py-2.5 text-[14px] font-semibold text-white hover:bg-[#273FA8] disabled:opacity-60"
                  disabled={joining} onClick={doJoin}>
                  {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radio className="h-4 w-4" />}
                  {isAuthed || !L.room?.waiting_room ? "Join now" : "Ask to join"}
                </button>
                <a href="/" className="rounded-lg border border-white/20 px-4 py-2.5 text-[13px] font-semibold text-slate-200 hover:bg-white/10">Back to LearnX</a>
              </div>
            </div>
            {/* self preview */}
            <div className="hidden flex-col items-center justify-center gap-2 border-l border-white/10 bg-[#0B1226] p-3 sm:flex">
              <div className="w-full">
                <PreviewTile stream={L.localStream} note={L.mediaNote} />
              </div>
              <div className="text-center text-[11px] leading-relaxed text-slate-500">This is what others will see{L.mediaNote ? "" : " — camera preview"}</div>
            </div>
          </div>
        </div>
      </Center>
    </Shell>;
  }

  /* ---------- live room ---------- */
  const chatOpen = L.room?.chat_open !== false;
  const badge = (k: PanelKey) => {
    if (k === "people") {
      const waitN = meHost ? L.waitingList.length : 0;
      return (waitN > 0 ? waitN : "") || L.parts.length;
    }
    if (k === "chat") return "";
    if (k === "qa") return L.qa.filter(q => q.status === "open").length || "";
    if (k === "polls") return L.poll.active || L.poll.results ? "!" : "";
    if (k === "quiz") return L.quiz.current || L.quiz.results || L.quiz.final ? "!" : "";
    return "";
  };
  const panelTabs: { key: PanelKey; label: string; icon: any }[] = [
    { key: "people", label: "People", icon: Users },
    { key: "chat", label: "Chat", icon: MessageSquare },
    { key: "qa", label: "Q&A", icon: HelpCircle },
    { key: "polls", label: "Polls", icon: BarChart3 },
    { key: "quiz", label: "Quiz", icon: Brain },
  ];

  return (
    <Shell>
      {/* top bar */}
      <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2">
        <a href="/" className="flex items-center gap-2 text-[13px] font-semibold text-slate-300 hover:text-white" title="Back to LearnX">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#3048B8] to-[#5EC16A] text-[12px] font-bold text-white">LX</span>
        </a>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-[14px] font-semibold text-white">{L.room?.title}</span>
            <span className="hidden rounded-full bg-[#5EC16A]/15 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-[#5EC16A] sm:inline">Live</span>
            {L.room?.locked && <span className="rounded-full bg-[#C93A32]/15 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-[#FF8A80]"><Lock className="mr-1 inline h-3 w-3" />Locked</span>}
            {L.presenting && <span className="hidden rounded-full bg-[#3048B8]/25 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-[#8AB4FF] sm:inline"><MonitorUp className="mr-1 inline h-3 w-3" />Presenting</span>}
          </div>
          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            <span className="font-mono">{code}</span>
            {meHost && <span className="flex items-center gap-1 text-[#FFC857]"><Crown className="h-3 w-3" /> You host this class</span>}
            {elapsed && <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{elapsed}</span>}
          </div>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${L.streamStatus === "online" ? "bg-[#5EC16A]/10 text-[#5EC16A]" : "bg-[#C93A32]/10 text-[#FF8A80]"}`}>
            {L.streamStatus === "online" ? <Wifi className="h-3 w-3" /> : <Loader2 className="h-3 w-3 animate-spin" />}
            {L.streamStatus === "online" ? "Connected" : L.streamStatus === "offline" ? "Offline" : "Reconnecting"}
          </span>
          <span className="flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-300"><Users className="h-3 w-3" />{L.parts.length + (meHost ? 0 : 1)}{meHost && L.waitingList.length > 0 ? ` +${L.waitingList.length} waiting` : ""}</span>
          <button
            onClick={() => { navigator.clipboard?.writeText(joinLink).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); }).catch(() => { }); }}
            className="flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:bg-white/10" title="Copy the join link">
            {copied ? <Check className="h-3 w-3 text-[#5EC16A]" /> : <Link2 className="h-3 w-3" />}
            {copied ? "Copied" : "Copy link"}
          </button>
          {meHost ? (
            confirmEnd ? (
              <span className="flex items-center gap-1.5">
                <button className="rounded-full bg-[#C93A32] px-3 py-1.5 text-[12px] font-bold text-white hover:bg-[#A32E28]" onClick={() => { setConfirmEnd(false); void L.hostEnd(); }}>End for everyone</button>
                <button className="rounded-full bg-white/10 px-3 py-1.5 text-[12px] font-semibold text-slate-200 hover:bg-white/20" onClick={() => setConfirmEnd(false)}>Keep class</button>
              </span>
            ) : (
              <button className="flex items-center gap-1.5 rounded-full bg-[#C93A32]/90 px-3.5 py-1.5 text-[12px] font-bold text-white hover:bg-[#C93A32]" onClick={() => setConfirmEnd(true)}>
                <PhoneOff className="h-3.5 w-3.5" /> End
              </button>
            )
          ) : (
            <button className="flex items-center gap-1.5 rounded-full bg-[#C93A32]/90 px-3.5 py-1.5 text-[12px] font-bold text-white hover:bg-[#C93A32]" onClick={() => void L.leave()}>
              <PhoneOff className="h-3.5 w-3.5" /> Leave
            </button>
          )}
        </div>
      </div>

      {/* body */}
      <div className="flex min-h-0 flex-1">
        <div className={`min-w-0 flex-1 p-3 ${panel ? "hidden md:block" : ""}`}>
          <Stage
            parts={L.parts} me={L.me} streams={L.streams} localStream={L.localStream}
            screenStream={L.screenStream} presenting={L.presenting} peerStates={L.peerStates}
          />
        </div>
        {panel && (
          <div className="flex w-full min-w-0 flex-col border-l border-white/10 bg-[#0D152E] md:w-[340px]">
            <div className="flex items-center gap-1 overflow-x-auto border-b border-white/10 px-2 py-1.5">
              {panelTabs.map(t => {
                const active = panel === t.key;
                const b = badge(t.key);
                return (
                  <button key={t.key} onClick={() => setPanel(active ? null : t.key)}
                    className={`relative flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold ${active ? "bg-[#3048B8] text-white" : "text-slate-300 hover:bg-white/10"}`}>
                    <t.icon className="h-3.5 w-3.5" /> {t.label}
                    {b !== "" && b !== undefined && (
                      <span className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${active ? "bg-white/25 text-white" : "bg-[#C93A32] text-white"}`}>{b}</span>
                    )}
                  </button>
                );
              })}
              <button className="ml-auto rounded-lg px-2 py-1.5 text-slate-400 hover:bg-white/10 hover:text-white" onClick={() => setPanel(null)} title="Close panel">✕</button>
            </div>
            <div className="min-h-0 flex-1">
              {panel === "people" && (
                <PeoplePanel
                  meHost={meHost} waiting={L.waitingList} parts={L.parts} me={L.me} locked={!!L.room?.locked} chatOpen={chatOpen} peerStates={L.peerStates}
                  onAdmit={id => L.admit(id).catch(() => { })} onDeny={id => L.deny(id).catch(() => { })} onAdmitAll={() => L.admitAll().catch(() => { })}
                  onRemove={id => L.remove(id).catch(() => { })} onMute={id => L.muteOne(id).catch(() => { })} onMuteAll={() => L.muteAll().catch(() => { })}
                  onLock={v => L.lockRoom(v).catch(() => { })} onChatLock={v => L.chatLock(v).catch(() => { })}
                />
              )}
              {panel === "chat" && (
                <ChatPanel msgs={L.msgs} canSend={chatOpen} isHost={meHost} onSend={b => L.sendChat(b)} />
              )}
              {panel === "qa" && (
                <QAPanel qa={L.qa} me={L.me} meHost={meHost} onAsk={b => L.askQa(b)} onUpvote={id => L.upvoteQa(id)}
                  onAnswer={(id, b) => L.answerQa(id, b)} onDismiss={id => L.dismissQa(id)} />
              )}
              {panel === "polls" && (
                <PollsPanel meHost={meHost} poll={L.poll} onCreate={p => L.createPoll(p)} onVote={(id, i) => L.votePoll(id, i)} onClose={id => L.closePoll(id)} />
              )}
              {panel === "quiz" && (
                <QuizPanel meHost={meHost} quiz={L.quiz} myPick={L.myQuizPicks}
                  onPick={(qz, qid, ch) => L.answerQuiz(qz, qid, ch)} onCreate={q => L.createQuiz(q)}
                  onLaunch={id => L.launchQuiz(id)} onClose={id => L.closeQuiz(id)}
                  onLocalPick={(qid, ch) => L.setQuizPick(qid, ch)} />
              )}
            </div>
          </div>
        )}
      </div>

      {/* control bar */}
      <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 px-3 py-2.5">
        <ControlBtn
          on={!(L.me?.muted ?? false)} onIcon={<Mic className="h-5 w-5" />} offIcon={<MicOff className="h-5 w-5" />}
          label={L.me?.muted ? "Unmute" : "Mute"}
          onClick={() => void L.setSelf({ muted: !L.me?.muted }).catch(() => { })} />
        <ControlBtn
          on={!(L.me?.video_on ?? false)} onIcon={<VideoIcon className="h-5 w-5" />} offIcon={<VideoOff className="h-5 w-5" />}
          label={L.me?.video_on ? "Camera off" : "Camera on"}
          onClick={() => void L.setSelf({ video_on: !L.me?.video_on }).catch(() => { })} />
        <ControlBtn
          on={!!L.me?.hand} onIcon={<Hand className="h-5 w-5" />} offIcon={<Hand className="h-5 w-5" />} onClass={ctrlBtnWarn}
          label={L.me?.hand ? "Lower hand" : "Raise hand"}
          onClick={() => void L.setSelf({ hand: !L.me?.hand }).catch(() => { })} />
        {meHost && (
          <>
            <ControlBtn
              on={L.presenting} onIcon={<MonitorUp className="h-5 w-5" />} offIcon={<MonitorUp className="h-5 w-5" />}
              label={L.presenting ? "Stop presenting" : "Share screen"}
              onClick={() => (L.presenting ? void L.stopScreenShare() : void L.startScreenShare().then(ok => { if (!ok) setToast("Screen share was cancelled"); }))} />
            <span className="mx-1 hidden h-8 w-px bg-white/10 sm:block" />
            <button className={ctrlBtnIdle} title="People &amp; waiting room" onClick={() => setPanel(panel === "people" ? null : "people")}><Users className="h-5 w-5" /></button>
            <button className={ctrlBtnIdle} title="Chat" onClick={() => setPanel(panel === "chat" ? null : "chat")}><MessageSquare className="h-5 w-5" /></button>
            <button className={ctrlBtnIdle} title="Q&amp;A" onClick={() => setPanel(panel === "qa" ? null : "qa")}><HelpCircle className="h-5 w-5" /></button>
            <button className={ctrlBtnIdle} title="Polls" onClick={() => setPanel(panel === "polls" ? null : "polls")}><BarChart3 className="h-5 w-5" /></button>
            <button className={ctrlBtnIdle} title="Quiz" onClick={() => setPanel(panel === "quiz" ? null : "quiz")}><Brain className="h-5 w-5" /></button>
          </>
        )}
        {!meHost && (
          <>
            <span className="mx-1 hidden h-8 w-px bg-white/10 sm:block" />
            <button className={ctrlBtnIdle} title="People" onClick={() => setPanel(panel === "people" ? null : "people")}><Users className="h-5 w-5" /></button>
            <button className={ctrlBtnIdle} title="Chat" onClick={() => setPanel(panel === "chat" ? null : "chat")}><MessageSquare className="h-5 w-5" /></button>
            <button className={ctrlBtnIdle} title="Q&amp;A" onClick={() => setPanel(panel === "qa" ? null : "qa")}><HelpCircle className="h-5 w-5" /></button>
            <button className={ctrlBtnIdle} title="Polls" onClick={() => setPanel(panel === "polls" ? null : "polls")}><BarChart3 className="h-5 w-5" /></button>
            <button className={ctrlBtnIdle} title="Quiz" onClick={() => setPanel(panel === "quiz" ? null : "quiz")}><Brain className="h-5 w-5" /></button>
          </>
        )}
        {meHost ? (
          confirmEnd ? (
            <span className="flex items-center gap-1.5">
              <button className="rounded-full bg-[#C93A32] px-4 py-2 text-[13px] font-bold text-white hover:bg-[#A32E28]" onClick={() => { setConfirmEnd(false); void L.hostEnd(); }}>End for everyone</button>
              <button className="rounded-full bg-white/10 px-3 py-2 text-[12px] font-semibold text-slate-200 hover:bg-white/20" onClick={() => setConfirmEnd(false)}>Keep class</button>
            </span>
          ) : (
            <button className={`${ctrlBtnDanger} px-5`} title="End class" onClick={() => setConfirmEnd(true)}><PhoneOff className="h-5 w-5" /></button>
          )
        ) : (
          <button className={`${ctrlBtnDanger} px-5`} title="Leave class" onClick={() => void L.leave()}><PhoneOff className="h-5 w-5" /></button>
        )}
      </div>

      {toast && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-full bg-[#0C142B]/95 px-4 py-2 text-[13px] font-medium text-white ring-1 ring-white/20 shadow-xl">
          {toast}
        </div>
      )}
    </Shell>
  );
}

/* ---------- small pieces ---------- */
function ControlBtn({ on, onIcon, offIcon, label, onClick, onClass }: any) {
  return (
    <button title={label} aria-label={label} onClick={onClick} className={on ? (onClass || ctrlBtnOn) : ctrlBtnIdle}>
      {on ? onIcon : offIcon}
    </button>
  );
}

function MicTogglePreview({ L }: { L: ReturnType<typeof useLiveClassroom> }) {
  const [on, setOn] = React.useState(true);
  return (
    <span className="flex items-center gap-1">
      <button onClick={() => { setOn(!on); if (L.localStream) L.localStream.getAudioTracks().forEach(t => (t.enabled = !on)); }}
        className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${on ? "bg-[#5EC16A]/20 text-[#5EC16A]" : "bg-[#C93A32]/20 text-[#FF8A80]"}`}>
        {on ? "mic on" : "mic off"}
      </button>
    </span>
  );
}

function PreviewTile({ stream, note }: { stream: MediaStream | null; note: string | null }) {
  const ref = React.useRef<HTMLVideoElement | null>(null);
  React.useEffect(() => {
    if (ref.current && stream) {
      if (ref.current.srcObject !== stream) ref.current.srcObject = stream;
      ref.current.play().catch(() => { /* autoplay guard */ });
    }
  }, [stream, stream?.id]);
  if (!stream) {
    return (
      <div className="flex aspect-video items-center justify-center rounded-xl bg-white/5 text-center text-[11px] leading-relaxed text-slate-500 ring-1 ring-white/10">
        {note || "Camera preview unavailable"}
      </div>
    );
  }
  return <video ref={ref} autoPlay playsInline muted className="aspect-video w-full scale-x-[-1] rounded-xl object-cover ring-1 ring-white/10" />;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#0A101F] text-white">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(1200px_500px_at_20%_-10%,rgba(48,72,184,0.18),transparent),radial-gradient(900px_400px_at_90%_110%,rgba(94,193,106,0.10),transparent)]" />
      <div className="relative flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-1 flex-col items-center justify-center gap-2.5 overflow-y-auto px-4 py-8">{children}</div>;
}
