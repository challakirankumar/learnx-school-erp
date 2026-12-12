"use client";
// Side panels — People (waiting room + host powers), Chat, Q&A, Polls, Quiz.
// Host-only controls render for the host alone and are enforced again by the
// server on every command; non-hosts never even see them.

import * as React from "react";
import {
  Users, MessageSquare, HelpCircle, BarChart3, Brain, Check, X, ChevronUp, ChevronDown,
  Plus, Trash2, Send, Lock, LockOpen, VolumeX, MicOff, Crown, Clock, Trophy, Zap, EyeOff, Timer,
} from "lucide-react";
import type { Part, WaitingP, Msg, QAItem, PollActive, PollResults, QuizCurrent, QuizResults, QuizFinal } from "./use-live";

export type PanelKey = "people" | "chat" | "qa" | "polls" | "quiz";

const btn = "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold transition-colors";
const btnGhost = `${btn} text-slate-300 hover:bg-white/10`;
const btnPrimary = `${btn} bg-[#3048B8] text-white hover:bg-[#273FA8]`;
const btnGreen = `${btn} bg-[#1F7A47] text-white hover:bg-[#17613A]`;
const btnDanger = `${btn} bg-[#C93A32] text-white hover:bg-[#A32E28]`;
const btnOutlineDanger = `${btn} border border-[#C93A32]/50 text-[#FF8A80] hover:bg-[#C93A32]/15`;
const inputDark = "w-full rounded-lg border border-white/15 bg-[#0C142B] px-3 py-2 text-[13px] text-white placeholder:text-slate-500 focus:border-[#3048B8] focus:outline-none";

function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between px-3 pt-3 pb-1.5 text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
      <span>{children}</span>{right}
    </div>
  );
}

/* ============ People ============ */
export function PeoplePanel({
  meHost, waiting, parts, me, onAdmit, onDeny, onAdmitAll, onRemove, onMute, onMuteAll, locked, onLock, chatOpen, onChatLock, peerStates,
}: {
  meHost: boolean; waiting: WaitingP[]; parts: Part[];
  me: { id: number } | null;
  locked: boolean; chatOpen: boolean; peerStates: Record<number, string>;
  onAdmit: (id: number) => void; onDeny: (id: number) => void; onAdmitAll: () => void;
  onRemove: (id: number) => void; onMute: (id: number) => void; onMuteAll: () => void;
  onLock: (v: boolean) => void; onChatLock: (v: boolean) => void;
}) {
  return (
    <div className="flex h-full flex-col overflow-y-auto pb-3">
      {meHost && (
        <>
          {waiting.length > 0 && (
            <>
              <SectionTitle right={
                <button className={btnGhost} onClick={onAdmitAll}>
                  <Check className="h-3.5 w-3.5" /> Admit all ({waiting.length})
                </button>
              }>Waiting to join · {waiting.length}</SectionTitle>
              <div className="space-y-2 px-3">
                {waiting.map(w => (
                  <div key={w.id} className="rounded-xl border border-[#FFC857]/30 bg-[#241F10] p-2.5">
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-medium text-white">{w.name}</div>
                        <div className="text-[11px] text-slate-400">{w.role === "guest" ? "Guest" : w.role} · waiting</div>
                      </div>
                      <button className={btnGreen} onClick={() => onAdmit(w.id)}><Check className="h-3.5 w-3.5" /> Admit</button>
                      <button className={btnOutlineDanger} onClick={() => onDeny(w.id)}><X className="h-3.5 w-3.5" /> Deny</button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
          <SectionTitle>Host controls</SectionTitle>
          <div className="flex flex-wrap gap-2 px-3">
            <button className={locked ? btnPrimary : btnGhost} onClick={() => onLock(!locked)}>
              {locked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />} {locked ? "Locked" : "Lock room"}
            </button>
            <button className={chatOpen ? btnGhost : btnPrimary} onClick={() => onChatLock(!chatOpen)}>
              <MessageSquare className="h-3.5 w-3.5" /> {chatOpen ? "Lock chat" : "Chat locked"}
            </button>
            <button className={btnGhost} onClick={onMuteAll}><VolumeX className="h-3.5 w-3.5" /> Mute all</button>
          </div>
          <div className="mt-1.5" />
        </>
      )}

      <SectionTitle>In the class · {parts.length}</SectionTitle>
      <div className="space-y-1 px-3">
        {parts.length === 0 && <div className="rounded-xl bg-white/5 px-3 py-4 text-center text-[12px] text-slate-400">No one else is here yet.</div>}
        {parts.length === 1 && (
          <div className="rounded-xl border border-dashed border-white/15 px-3 py-3 text-center text-[12px] leading-relaxed text-slate-400">
            Only you so far — share the class link; joiners land in the waiting room.
          </div>
        )}
        {parts.map(p => {
          const meRow = p.id === me?.id;
          const pc = meHost || meRow ? null : peerStates[p.id];
          return (
            <div key={p.id} className={`flex items-center gap-2 rounded-xl px-2.5 py-2 ${p.hand ? "bg-[#FFC857]/10 ring-1 ring-[#FFC857]/30" : "bg-white/5"}`}>
              <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white ${p.role === "host" ? "bg-gradient-to-br from-[#B78844] to-[#8A5CF6]" : "bg-gradient-to-br from-[#3048B8] to-[#5EC16A]"}`}>
                {p.name.split(/\s+/).slice(0, 2).map(x => x[0]?.toUpperCase() || "").join("")}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 truncate text-[13px] font-medium text-white">
                  {p.name}{meRow && <span className="text-[11px] font-normal text-slate-400">(you)</span>}
                  {p.role === "host" && <Crown className="h-3 w-3 text-[#FFC857]" />}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  {p.muted && <MicOff className="h-3 w-3 text-[#FF8A80]" />}
                  {p.hand && <span className="text-[#FFC857]">Hand raised</span>}
                  {!p.muted && !p.hand && (p.role === "host" ? "Host · creator" : p.role)}
                  {pc && pc !== "connected" && <span className="text-slate-500">· {pc}</span>}
                </div>
              </div>
              {meHost && !meRow && (
                <div className="flex shrink-0 gap-1">
                  {!p.muted && <button className={btnGhost} onClick={() => onMute(p.id)} title="Mute for everyone"><MicOff className="h-3.5 w-3.5" /></button>}
                  <button className={btnGhost + " !text-[#FF8A80] hover:!bg-[#C93A32]/15"} onClick={() => onRemove(p.id)} title="Remove from class"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {parts.length >= 12 && (
        <div className="mx-3 mt-3 rounded-xl border border-white/10 bg-white/5 p-2.5 text-[11px] leading-relaxed text-slate-400">
          Tip: with {parts.length}+ people, ask students to keep cameras off on weak networks — this classroom is peer-to-peer, so every stream counts.
        </div>
      )}
    </div>
  );
}

/* ============ Chat ============ */
export function ChatPanel({ msgs, canSend, isHost, onSend }: {
  msgs: Msg[]; canSend: boolean; isHost: boolean; onSend: (b: string) => Promise<any>;
}) {
  const [draft, setDraft] = React.useState("");
  const [err, setErr] = React.useState("");
  const listRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [msgs.length]);
  const send = async () => {
    const body = draft.trim();
    if (!body) return;
    setErr("");
    try { await onSend(body); setDraft(""); } catch (e: any) { setErr(e?.message || "Could not send"); }
  };
  return (
    <div className="flex h-full flex-col">
      <div ref={listRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pt-3">
        {msgs.length === 0 && <div className="rounded-xl bg-white/5 px-3 py-4 text-center text-[12px] text-slate-400">No messages yet — say hello.</div>}
        {msgs.map(m => m.kind === "system" ? (
          <div key={m.id} className="flex justify-center py-0.5">
            <span className="rounded-full bg-white/5 px-2.5 py-1 text-[11px] text-slate-400">{m.body}</span>
          </div>
        ) : (
          <div key={m.id} className="rounded-xl bg-white/5 px-3 py-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[12.5px] font-semibold text-[#8AB4FF]">{m.author}</span>
              <span className="text-[10px] text-slate-500">{String(m.created_at || "").slice(11, 16)}</span>
            </div>
            <div className="mt-0.5 whitespace-pre-wrap break-words text-[13px] text-white">{m.body}</div>
          </div>
        ))}
      </div>
      <div className="border-t border-white/10 p-3">
        {!canSend && !isHost && (
          <div className="mb-2 flex items-center gap-1.5 rounded-lg bg-[#C93A32]/15 px-2.5 py-2 text-[12px] text-[#FF8A80]">
            <Lock className="h-3.5 w-3.5" /> Chat is locked by the host
          </div>
        )}
        {err && <div className="mb-2 text-[12px] text-[#FF8A80]">{err}</div>}
        <div className="flex gap-2">
          <input className={inputDark} value={draft} onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
            placeholder={canSend || isHost ? "Message everyone…" : "Chat locked"} disabled={!canSend && !isHost} maxLength={500} />
          <button className={btnPrimary} onClick={send} disabled={(!canSend && !isHost) || !draft.trim()}><Send className="h-4 w-4" /></button>
        </div>
      </div>
    </div>
  );
}

/* ============ Q&A ============ */
export function QAPanel({ qa, me, meHost, onAsk, onUpvote, onAnswer, onDismiss }: {
  qa: QAItem[]; me: { id: number } | null; meHost: boolean;
  onAsk: (b: string) => Promise<any>; onUpvote: (id: number) => Promise<any>;
  onAnswer: (id: number, b: string) => Promise<any>; onDismiss: (id: number) => Promise<any>;
}) {
  const [draft, setDraft] = React.useState("");
  const [answering, setAnswering] = React.useState<number | null>(null);
  const [answerText, setAnswerText] = React.useState("");
  const [err, setErr] = React.useState("");
  const open = qa.filter(q => q.status === "open").sort((a, b) => b.upvoters.length - a.upvoters.length || b.id - a.id);
  const answered = qa.filter(q => q.status === "answered").reverse();
  const ask = async () => {
    const body = draft.trim();
    if (body.length < 3) return;
    setErr("");
    try { await onAsk(body); setDraft(""); } catch (e: any) { setErr(e?.message || "Could not send"); }
  };
  const submitAnswer = async (id: number) => {
    const t = answerText.trim();
    if (!t) return;
    try { await onAnswer(id, t); setAnswering(null); setAnswerText(""); } catch (e: any) { setErr(e?.message || "Could not answer"); }
  };
  const QRow = ({ q }: { q: QAItem }) => {
    const mine = !!me && q.upvoters.includes(me.id);
    return (
      <div className={`rounded-xl p-2.5 ${q.status === "answered" ? "bg-white/5" : "bg-white/5 ring-1 ring-white/10"}`}>
        <div className="flex items-start gap-2">
          <button onClick={() => onUpvote(q.id).catch(() => { })}
            className={`flex min-w-[44px] shrink-0 flex-col items-center rounded-lg px-1.5 py-1 ${mine ? "bg-[#3048B8] text-white" : "bg-white/10 text-slate-300 hover:bg-white/20"}`}>
            <ChevronUp className="h-4 w-4" /><span className="text-[12px] font-semibold leading-none">{q.upvoters.length}</span>
          </button>
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-semibold text-[#8AB4FF]">{q.author}</div>
            <div className="mt-0.5 whitespace-pre-wrap break-words text-[13px] text-white">{q.body}</div>
            {q.status === "answered" && (
              <div className="mt-2 rounded-lg border-l-2 border-[#5EC16A] bg-[#12251B]/60 px-2.5 py-1.5">
                <div className="text-[11px] font-semibold text-[#5EC16A]">{q.answered_by} answered</div>
                <div className="mt-0.5 text-[12.5px] text-slate-200">{q.answer}</div>
              </div>
            )}
          </div>
          {meHost && q.status === "open" && (
            <div className="flex shrink-0 flex-col gap-1">
              {answering === q.id ? (
                <div className="w-[210px] space-y-1.5 rounded-lg bg-[#0C142B] p-2 ring-1 ring-white/15">
                  <textarea className={inputDark + " h-16 resize-none"} value={answerText} onChange={e => setAnswerText(e.target.value)} placeholder="Type the answer…" />
                  <div className="flex gap-1.5">
                    <button className={btnGreen} onClick={() => submitAnswer(q.id)}>Answer</button>
                    <button className={btnGhost} onClick={() => { setAnswering(null); setAnswerText(""); }}>Cancel</button>
                  </div>
                </div>
              ) : (
                <>
                  <button className={btnGhost} onClick={() => { setAnswering(q.id); setAnswerText(""); }}>Answer</button>
                  <button className={btnGhost + " !text-[#FF8A80]"} onClick={() => onDismiss(q.id).catch(() => { })}><EyeOff className="h-3.5 w-3.5" /></button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };
  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pt-3">
        {open.length === 0 && answered.length === 0 && (
          <div className="rounded-xl bg-white/5 px-3 py-4 text-center text-[12px] text-slate-400">No questions yet. Ask the host anything about the class.</div>
        )}
        {open.length > 0 && <SectionTitle>Open · upvoted first</SectionTitle>}
        {open.map(q => <QRow key={q.id} q={q} />)}
        {answered.length > 0 && <SectionTitle>Answered</SectionTitle>}
        {answered.map(q => <QRow key={q.id} q={q} />)}
      </div>
      <div className="border-t border-white/10 p-3">
        {err && <div className="mb-2 text-[12px] text-[#FF8A80]">{err}</div>}
        <div className="flex gap-2">
          <input className={inputDark} value={draft} onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void ask(); } }}
            placeholder="Ask a question…" maxLength={300} />
          <button className={btnPrimary} onClick={ask} disabled={draft.trim().length < 3}><Send className="h-4 w-4" /></button>
        </div>
      </div>
    </div>
  );
}

/* ============ Polls ============ */
export function PollsPanel({ meHost, poll, onCreate, onVote, onClose, busy }: {
  meHost: boolean;
  poll: { active: PollActive | null; live: { counts: Record<string, number>; total: number } | null; results: PollResults | null };
  onCreate: (p: { question: string; options: string[]; anonymous: boolean }) => Promise<any>;
  onVote: (pollId: number, i: number) => Promise<any>;
  onClose: (pollId: number) => Promise<any>;
  busy?: boolean;
}) {
  const [composing, setComposing] = React.useState(false);
  const [question, setQuestion] = React.useState("");
  const [options, setOptions] = React.useState<string[]>(["", ""]);
  const [anonymous, setAnonymous] = React.useState(false);
  const [err, setErr] = React.useState("");

  const startCompose = () => { setComposing(true); setQuestion(""); setOptions(["", ""]); setAnonymous(false); setErr(""); };
  const submit = async () => {
    const opts = options.map(o => o.trim()).filter(Boolean);
    if (question.trim().length < 3 || opts.length < 2) { setErr("Add a question and at least 2 options"); return; }
    try {
      await onCreate({ question: question.trim(), options: opts, anonymous });
      setComposing(false);
    } catch (e: any) { setErr(e?.message || "Could not create the poll"); }
  };

  if (poll.active) {
    const a = poll.active;
    const mine = a.myVote;
    const liveCounts = meHost && poll.live ? poll.live.counts : null;
    const liveTotal = meHost && poll.live ? poll.live.total : null;
    return (
      <div className="flex h-full flex-col overflow-y-auto">
        <div className="px-3 pt-3">
          <div className="rounded-2xl bg-white/5 p-3 ring-1 ring-[#3048B8]/40">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[#8AB4FF]">
              <BarChart3 className="h-3.5 w-3.5" /> Live poll
            </div>
            <div className="mt-1.5 text-[15px] font-semibold text-white">{a.question}</div>
            <div className="mt-0.5 text-[11px] text-slate-400">{a.anonymous ? "Anonymous" : "Names shown on close"} · {meHost ? `${liveTotal ?? 0} voted` : mine !== null ? "Tap another option to change" : "Pick one"}</div>
            <div className="mt-3 space-y-2">
              {a.options.map((o, i) => {
                const picked = mine === i;
                const n = liveCounts?.[String(i)] ?? null;
                return (
                  <button key={i} disabled={meHost && !poll.live /* host may also vote? no — host votes too; keep enabled */}
                    onClick={() => onVote(a.id, i).catch(() => { })}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition-colors ${picked ? "bg-[#3048B8] text-white ring-1 ring-[#8AB4FF]" : "bg-white/5 text-slate-200 hover:bg-white/10 ring-1 ring-white/10"}`}>
                    <span className="flex items-center gap-2">
                      <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${picked ? "bg-white text-[#3048B8]" : "bg-white/10"}`}>{String.fromCharCode(65 + i)}</span>
                      {o}
                    </span>
                    {n !== null && <span className="text-[12px] text-slate-300">{n}</span>}
                  </button>
                );
              })}
            </div>
            {meHost && (
              <button className={btnGreen + " mt-3 w-full justify-center"} onClick={() => onClose(a.id).catch(() => { })} disabled={busy}>
                Close poll &amp; show results
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (poll.results) {
    const res = poll.results;
    const max = Math.max(1, ...Object.values(res.counts).map(Number));
    return (
      <div className="flex h-full flex-col overflow-y-auto">
        <div className="px-3 pt-3">
          <div className="rounded-2xl bg-white/5 p-3 ring-1 ring-[#5EC16A]/30">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[#5EC16A]">
              <Trophy className="h-3.5 w-3.5" /> Results · {res.total} {res.total === 1 ? "vote" : "votes"}
            </div>
            <div className="mt-1.5 text-[15px] font-semibold text-white">{res.poll.question}</div>
            <div className="mt-3 space-y-2.5">
              {res.poll.options.map((o, i) => {
                const n = Number(res.counts[String(i)] || 0);
                const pct = res.total ? Math.round((n / res.total) * 100) : 0;
                return (
                  <div key={i}>
                    <div className="flex items-center justify-between text-[12.5px] font-medium text-slate-200">
                      <span>{String.fromCharCode(65 + i)}. {o}</span><span>{n} · {pct}%</span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full rounded-full bg-gradient-to-r from-[#3048B8] to-[#5EC16A]" style={{ width: `${Math.max(3, (n / max) * 100)}%` }} />
                    </div>
                    {res.roster && (
                      <div className="mt-1 text-[11px] text-slate-400">
                        {res.roster.filter(r => r.option_index === i).map(r => r.name).join(", ") || "—"}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {!res.roster && <div className="mt-2 text-[11px] text-slate-500">Anonymous poll — individual votes are not shown.</div>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="px-3 pt-3">
        {meHost ? composing ? (
          <div className="rounded-2xl bg-white/5 p-3 ring-1 ring-white/10">
            <input className={inputDark} placeholder="Poll question…" value={question} onChange={e => setQuestion(e.target.value)} maxLength={200} />
            <div className="mt-2 space-y-2">
              {options.map((o, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-[11px] font-semibold text-slate-300">{String.fromCharCode(65 + i)}</span>
                  <input className={inputDark} value={o} onChange={e => setOptions(opts => opts.map((x, j) => j === i ? e.target.value : x))} placeholder={`Option ${i + 1}`} maxLength={80} />
                  {options.length > 2 && <button className={btnGhost} onClick={() => setOptions(opts => opts.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></button>}
                </div>
              ))}
              {options.length < 6 && (
                <button className={btnGhost} onClick={() => setOptions(opts => [...opts, ""])}><Plus className="h-3.5 w-3.5" /> Add option</button>
              )}
            </div>
            <label className="mt-3 flex items-center gap-2 text-[12.5px] text-slate-300">
              <input type="checkbox" checked={anonymous} onChange={e => setAnonymous(e.target.checked)} className="h-4 w-4 accent-[#3048B8]" />
              Anonymous — don&apos;t show who picked what
            </label>
            {err && <div className="mt-2 text-[12px] text-[#FF8A80]">{err}</div>}
            <div className="mt-3 flex gap-2">
              <button className={btnPrimary} onClick={submit}>Start poll</button>
              <button className={btnGhost} onClick={() => setComposing(false)}>Cancel</button>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-white/15 p-4 text-center">
            <BarChart3 className="mx-auto h-6 w-6 text-slate-500" />
            <div className="mt-2 text-[13px] font-medium text-white">Run a quick poll</div>
            <div className="mt-1 text-[12px] leading-relaxed text-slate-400">Everyone votes live; you watch the tally, then close it to reveal results.</div>
            <button className={btnPrimary + " mt-3"} onClick={startCompose}><Plus className="h-4 w-4" /> New poll</button>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-white/15 p-4 text-center">
            <BarChart3 className="mx-auto h-6 w-6 text-slate-500" />
            <div className="mt-2 text-[13px] font-medium text-white">No poll running</div>
            <div className="mt-1 text-[12px] text-slate-400">When the host starts a poll, it appears here instantly.</div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============ Quiz ============ */
export function QuizPanel({
  meHost, quiz, myPick, onPick, onCreate, onLaunch, onClose, onLocalPick, busy,
}: {
  meHost: boolean;
  quiz: { meta: { id: number; title: string; total: number } | null; current: QuizCurrent | null; results: QuizResults | null; final: QuizFinal | null };
  myPick: Record<number, number>;
  onPick: (quizId: number, questionId: number, choice: number) => Promise<any>;
  onCreate: (q: { title: string; questions: any[] }) => Promise<any>;
  onLaunch: (id: number) => Promise<any>;
  onClose: (id: number) => Promise<any>;
  onLocalPick: (questionId: number, choice: number) => void;
  busy?: boolean;
}) {
  const [composing, setComposing] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [qs, setQs] = React.useState<any[]>([{ prompt: "", options: ["", "", "", ""], answer_index: 0, time_sec: 30 }]);
  const [draftId, setDraftId] = React.useState<number | null>(null);
  const [err, setErr] = React.useState("");
  const startCompose = () => { setComposing(true); setErr(""); };
  const [now, setNow] = React.useState(Date.now());
  React.useEffect(() => {
    if (!quiz.current) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [quiz.current?.question_id]);

  const build = async () => {
    const cleanQs = qs.map(q => ({ ...q, prompt: q.prompt.trim(), options: q.options.map((o: string) => o.trim()) }));
    if (title.trim().length < 3) { setErr("Give the quiz a title"); return; }
    if (cleanQs.some(q => q.prompt.length < 3 || q.options.some((o: string) => !o))) { setErr("Fill every prompt and all 4 options"); return; }
    try {
      const out: any = await onCreate({ title: title.trim(), questions: cleanQs });
      setDraftId(out.id);
      setComposing(false);
      setErr("");
    } catch (e: any) { setErr(e?.message || "Could not build the quiz"); }
  };

  /* live question */
  if (quiz.current) {
    const q = quiz.current;
    const left = Math.max(0, Math.round((q.ends_at - now) / 1000));
    const secs = Math.max(1, q.time_sec);
    const width = Math.max(2, (left / secs) * 100);
    const picked = myPick[q.question_id];
    return (
      <div className="flex h-full flex-col overflow-y-auto">
        <div className="px-3 pt-3">
          <div className="rounded-2xl bg-white/5 p-3 ring-1 ring-[#8A5CF6]/40">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#C4B5FD]">
                <Brain className="h-3.5 w-3.5" /> Question {q.idx + 1}/{q.total}
              </span>
              <span className="flex items-center gap-1 text-[13px] font-bold text-white"><Timer className="h-4 w-4 text-[#FFC857]" />{left}s</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-[#FFC857] transition-[width] duration-300" style={{ width: `${width}%` }} />
            </div>
            <div className="mt-3 text-[15px] font-semibold leading-snug text-white">{q.prompt}</div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {q.options.map((o, i) => {
                const pickedThis = picked === i;
                return (
                  <button key={i} onClick={() => { onLocalPick(q.question_id, i); onPick(q.quiz_id, q.question_id, i).catch(() => { }); }}
                    className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium ${pickedThis ? "bg-[#3048B8] text-white ring-1 ring-[#8AB4FF]" : "bg-white/5 text-slate-200 hover:bg-white/10 ring-1 ring-white/10"}`}>
                    <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${pickedThis ? "bg-white text-[#3048B8]" : "bg-white/10"}`}>{String.fromCharCode(65 + i)}</span>
                    {o}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 text-[11px] text-slate-400">
              {picked !== undefined ? "Answer locked — first answer counts" : "Pick an answer before the timer ends"}
            </div>
            {meHost && <button className={btnOutlineDanger + " mt-2"} onClick={() => onClose(q.quiz_id).catch(() => { })}>End quiz now</button>}
          </div>
        </div>
      </div>
    );
  }

  /* per-question results */
  if (quiz.results) {
    const r = quiz.results;
    return (
      <div className="flex h-full flex-col overflow-y-auto">
        <div className="px-3 pt-3">
          <div className="rounded-2xl bg-white/5 p-3 ring-1 ring-[#5EC16A]/30">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-[#5EC16A]">
              <span className="flex items-center gap-1.5"><Zap className="h-3.5 w-3.5" /> Question {r.idx + 1} results</span>
              <span>{r.answered} answered</span>
            </div>
            {r.leaderboard.slice(0, 5).map(b => (
              <div key={b.rank} className="mt-1.5 flex items-center gap-2 rounded-lg bg-white/5 px-2.5 py-1.5">
                <span className="text-[12px] font-bold text-[#FFC857]">#{b.rank}</span>
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-white">{b.name}</span>
                <span className="text-[12px] font-semibold text-[#5EC16A]">{b.points} pts</span>
              </div>
            ))}
            <div className="mt-2 text-center text-[11px] text-slate-400">Next question in {Math.ceil((r.next_in || 4500) / 1000)}s…</div>
          </div>
        </div>
      </div>
    );
  }

  /* final */
  if (quiz.final) {
    const f = quiz.final;
    return (
      <div className="flex h-full flex-col overflow-y-auto">
        <div className="px-3 pt-3">
          <div className="rounded-2xl bg-white/5 p-3 ring-1 ring-[#FFC857]/40">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[#FFC857]">
              <Trophy className="h-3.5 w-3.5" /> Final scores
            </div>
            <div className="mt-3 space-y-1.5">
              {f.leaderboard.map(b => (
                <div key={b.rank} className={`flex items-center gap-2 rounded-lg px-2.5 py-2 ${b.rank === 1 ? "bg-[#FFC857]/15 ring-1 ring-[#FFC857]/40" : "bg-white/5"}`}>
                  <span className="text-[12px] font-bold text-[#FFC857]">#{b.rank}</span>
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-white">{b.name}</span>
                  <span className="text-[12px] text-slate-400">{b.correct ?? "—"} correct</span>
                  <span className="text-[12px] font-semibold text-[#5EC16A]">{b.points} pts</span>
                </div>
              ))}
              {f.leaderboard.length === 0 && <div className="text-[12px] text-slate-400">No one answered this quiz.</div>}
            </div>
            {meHost && f.per_participant.length > 0 && (
              <div className="mt-3 border-t border-white/10 pt-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Per student</div>
                {f.per_participant.map(s => (
                  <div key={s.name} className="mt-1 flex items-center justify-between text-[12px] text-slate-300">
                    <span>{s.name}</span><span>{s.points} pts · {s.correct}/{s.answered}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  /* host: compose / draft */
  if (meHost) {
    if (composing) {
      return (
        <div className="flex h-full flex-col overflow-y-auto">
          <div className="px-3 pt-3">
            <div className="rounded-2xl bg-white/5 p-3 ring-1 ring-white/10">
              <input className={inputDark} placeholder="Quiz title…" value={title} onChange={e => setTitle(e.target.value)} maxLength={120} />
              <div className="mt-3 space-y-3">
                {qs.map((q, qi) => (
                  <div key={qi} className="rounded-xl bg-[#0C142B] p-2.5 ring-1 ring-white/10">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Q{qi + 1}</span>
                      {qs.length > 1 && <button className={btnGhost} onClick={() => setQs(x => x.filter((_, j) => j !== qi))}><Trash2 className="h-3.5 w-3.5" /></button>}
                    </div>
                    <input className={inputDark + " mt-1.5"} placeholder="Question prompt…" value={q.prompt}
                      onChange={e => setQs(x => x.map((y, j) => j === qi ? { ...y, prompt: e.target.value } : y))} maxLength={300} />
                    <div className="mt-2 space-y-1.5">
                      {q.options.map((o: string, oi: number) => (
                        <div key={oi} className="flex items-center gap-2">
                          <button onClick={() => setQs(x => x.map((y, j) => j === qi ? { ...y, answer_index: oi } : y))}
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${q.answer_index === oi ? "bg-[#5EC16A] text-[#0B2E13]" : "bg-white/10 text-slate-300"}`}>
                            {String.fromCharCode(65 + oi)}
                          </button>
                          <input className={inputDark} value={o} placeholder={`Option ${String.fromCharCode(65 + oi)}`}
                            onChange={e => setQs(x => x.map((y, j) => j === qi ? { ...y, options: y.options.map((z, zj) => zj === oi ? e.target.value : z) } : y))} maxLength={100} />
                        </div>
                      ))}
                    </div>
                    <div className="mt-2 flex items-center gap-2 text-[12px] text-slate-400">
                      <Clock className="h-3.5 w-3.5" />
                      <input type="range" min={10} max={120} step={5} value={q.time_sec}
                        onChange={e => setQs(x => x.map((y, j) => j === qi ? { ...y, time_sec: Number(e.target.value) } : y))} className="flex-1 accent-[#3048B8]" />
                      <span className="w-14 text-right text-white">{q.time_sec}s</span>
                    </div>
                    <div className="mt-1 text-[10.5px] text-slate-500">Green letter = correct answer · 100 pts + up to 50 for speed</div>
                  </div>
                ))}
              </div>
              {qs.length < 30 && <button className={btnGhost + " mt-2"} onClick={() => setQs(x => [...x, { prompt: "", options: ["", "", "", ""], answer_index: 0, time_sec: 30 }])}><Plus className="h-3.5 w-3.5" /> Add question</button>}
              {err && <div className="mt-2 text-[12px] text-[#FF8A80]">{err}</div>}
              <div className="mt-3 flex gap-2">
                <button className={btnPrimary} onClick={build}>Build quiz</button>
                <button className={btnGhost} onClick={() => setComposing(false)}>Cancel</button>
              </div>
            </div>
          </div>
        </div>
      );
    }
    if (draftId) {
      return (
        <div className="flex h-full flex-col overflow-y-auto">
          <div className="px-3 pt-3">
            <div className="rounded-2xl bg-white/5 p-4 text-center ring-1 ring-[#8A5CF6]/40">
              <Brain className="mx-auto h-6 w-6 text-[#C4B5FD]" />
              <div className="mt-2 text-[14px] font-semibold text-white">{title}</div>
              <div className="mt-1 text-[12px] text-slate-400">{qs.length} question{qs.length > 1 ? "s" : ""} ready — everyone answers on their screen, timed by the server.</div>
              <div className="mt-3 flex justify-center gap-2">
                <button className={btnPrimary} disabled={busy} onClick={() => onLaunch(draftId).then(() => { }).catch((e: any) => setErr(e?.message || "Could not launch"))}>
                  <Zap className="h-4 w-4" /> Launch quiz
                </button>
                <button className={btnGhost} onClick={startCompose}>Edit again</button>
              </div>
              {err && <div className="mt-2 text-[12px] text-[#FF8A80]">{err}</div>}
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="flex h-full flex-col overflow-y-auto">
        <div className="px-3 pt-3">
          <div className="rounded-2xl border border-dashed border-white/15 p-4 text-center">
            <Brain className="mx-auto h-6 w-6 text-slate-500" />
            <div className="mt-2 text-[13px] font-medium text-white">Run a timed quiz</div>
            <div className="mt-1 text-[12px] leading-relaxed text-slate-400">Server-timed questions, speed bonus points, live leaderboard after every question.</div>
            <button className={btnPrimary + " mt-3"} onClick={startCompose}><Plus className="h-4 w-4" /> New quiz</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="px-3 pt-3">
        <div className="rounded-2xl border border-dashed border-white/15 p-4 text-center">
          <Brain className="mx-auto h-6 w-6 text-slate-500" />
          <div className="mt-2 text-[13px] font-medium text-white">No quiz running</div>
          <div className="mt-1 text-[12px] text-slate-400">When the host launches a quiz, questions appear here with a countdown.</div>
        </div>
      </div>
    </div>
  );
}
