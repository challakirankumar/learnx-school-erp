"use client";
// ZENO — Intelligent School Assistant. A robot in the bottom-right corner of every page ("ZENO ·
// Quick Help"); it opens a panel docked on the right that narrows the page instead of covering it.
// Header: new chat · usage · your chats · close. Chat: suggestions, answers from the school's own
// records with "Checked: …" chips, links to the right screen, and confirm cards for any change
// (approve leave, publish a notice) — nothing changes until the person confirms. Attach a text
// file or tap the mic to speak. Chats are private; usage is counted against the school allowance.
import * as React from "react";
import { create } from "zustand";
import { ArrowLeft, ArrowRight, BarChart3, Check, Copy, FileText, History, Loader2, Mic, Paperclip, Send, SquarePen, Trash2, X } from "lucide-react";
import { api } from "@/lib/school/api";
import { money } from "@/lib/school/locale";
import { useApp } from "@/lib/school/store";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------- open / closed (shared with the app shell) */
export const useZeno = create<{ open: boolean; setOpen: (v: boolean) => void }>((set) => ({ open: false, setOpen: (open) => set({ open }) }));
export const ZENO_WIDTH = 420;

type Act = { id: string; kind: "leave_decide" | "notice_publish"; label: string; tone?: string; summary: string; needsNote?: boolean; editable?: boolean; status: string; args: any };
type Msg = { id: number | string; role: "user" | "assistant"; content: string; checked?: string[]; links?: { label: string; nav: any }[]; actions?: Act[]; draft?: { title: string; body: string; audience?: string } | null; followups?: string[]; attachment?: { name: string } | null; pending?: boolean; cc?: any };
type Chat = { id: number; title: string; updated_at: string; created_at: string; messages: number };

const GRAD = "bg-[linear-gradient(112deg,#1C2F86_0%,#2348D6_48%,#6A35E3_100%)]";
const BUBBLE = "bg-[linear-gradient(100deg,#2B4FE0_0%,#4F46E5_55%,#7036E6_100%)]";

/* ---------------------------------------------------------------- the robot */
export function ZenoAvatar({ size = 44, dot = true, glow = true }: { size?: number; dot?: boolean; glow?: boolean }) {
  // The original ZENO artwork (public/zeno/zeno-avatar.png), with its green "online" dot on the ring.
  return (
    <span className="relative inline-flex shrink-0 rounded-full" style={{ width: size, height: size, boxShadow: glow ? "0 0 0 1px rgba(125,190,255,0.25), 0 0 14px rgba(59,130,246,0.38), 0 4px 12px rgba(30,64,175,0.22)" : undefined }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/zeno/zeno-avatar.png" alt="" width={size} height={size} draggable={false} className="h-full w-full select-none rounded-full" />
      {dot && (
        <span aria-hidden className="absolute rounded-full border-white bg-[radial-gradient(circle_at_32%_28%,#C2F7B8_0%,#79E05E_32%,#5BC743_62%,#3E8D29_100%)]"
          style={{ width: size * 0.165, height: size * 0.165, left: `${83.6 - 8.25}%`, top: `${15.2 - 8.25}%`, borderWidth: Math.max(1.25, size * 0.022) }} />
      )}
    </span>
  );
}

/* ---------------------------------------------------------------- tiny markdown (bold, lists, tables, headings, quotes) */
const fmtMoney = (s: string) => s.replace(/\{\{m:(-?[\d.]+)\}\}/g, (_, v) => money(Number(v), Number(v) % 1 ? 2 : 0));
function inline(s: string, key: string): React.ReactNode[] {
  return fmtMoney(s).split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    /^\*\*[^*]+\*\*$/.test(part) ? <strong key={`${key}-${i}`} className="font-semibold text-[#0B1020]">{part.slice(2, -2)}</strong> : <React.Fragment key={`${key}-${i}`}>{part}</React.Fragment>);
}
export function ZenoMarkdown({ text }: { text: string }) {
  const lines = String(text || "").split("\n");
  const out: React.ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (/^\*[^*].*[^*]\*$/.test(l.trim())) { out.push(<p key={i} className="text-[11px] leading-snug text-[#64748B]">{l.trim().slice(1, -1)}</p>); i++; continue; }
    if (/^###?\s/.test(l)) { out.push(<div key={i} className="pt-1 text-[13px] font-bold uppercase tracking-[0.04em] text-[#3346B8]">{inline(l.replace(/^#+\s/, ""), `h${i}`)}</div>); i++; continue; }
    if (/^\|/.test(l) && /^\|?\s*-{2,}/.test(lines[i + 1] || "")) {
      const cells = (r: string) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = cells(l); const rows: string[][] = [];
      i += 2;
      while (i < lines.length && /^\|/.test(lines[i])) { rows.push(cells(lines[i])); i++; }
      const isNum = (c: string) => /^\s*(\{\{m:[-\d.]+\}\}|[-–₹$€£]?\s?[\d.,]+\s?%?)\s*$/.test(c);
      const numCol = head.map((_, k) => rows.length > 0 && rows.every((r) => !r[k] || isNum(r[k])) && rows.some((r) => r[k]));
      out.push(
        <div key={`t${i}`} className="-mx-1 overflow-x-auto">
          <table className={cn("w-full border-collapse", head.length > 5 ? "text-[11px]" : "text-[12px]")}>
            <thead><tr>{head.map((h, k) => <th key={k} className={cn("whitespace-nowrap border-b border-[#E3E7F3] py-1", head.length > 5 ? "px-1" : "px-1.5", " text-left font-semibold text-[#64748B]", numCol[k] && "text-right")}>{h}</th>)}</tr></thead>
            <tbody>{rows.map((r, ri) => <tr key={ri}>{r.map((c, k) => <td key={k} className={cn("border-b border-[#F1F3F9] py-1 align-top", head.length > 5 ? "px-1" : "px-1.5", numCol[k] ? "whitespace-nowrap text-right tabular-nums" : (head.length > 4 || /^\d{1,2}:\d{2}\s*[–-]\s*\d{1,2}:\d{2}$/.test(c)) && "whitespace-nowrap tabular-nums")}>{inline(c, `c${ri}${k}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>);
      continue;
    }
    if (/^\s*([-•]|\d+\.)\s/.test(l)) {
      const ordered = /^\s*\d+\./.test(l);
      const items: string[][] = [];
      while (i < lines.length && (/^\s*([-•]|\d+\.)\s/.test(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && items.length))) {
        if (/^\s*([-•]|\d+\.)\s/.test(lines[i])) items.push([lines[i].replace(/^\s*([-•]|\d+\.)\s/, "")]);
        else items[items.length - 1].push(lines[i].trim());
        i++;
      }
      const L = ordered ? "ol" : "ul";
      out.push(<L key={`l${i}`} className={cn("space-y-1 pl-5", ordered ? "list-decimal" : "list-disc marker:text-[#94A3B8]")}>{items.map((it, k) => <li key={k}>{inline(it[0], `li${i}${k}`)}{it.slice(1).map((x, j) => <div key={j} className="text-[12.5px] text-[#64748B]">{inline(x, `lx${i}${k}${j}`)}</div>)}</li>)}</L>);
      continue;
    }
    if (/^>\s?/.test(l)) { out.push(<blockquote key={i} className="border-l-2 border-[#C7D2FE] pl-3 text-[#475569]">{inline(l.replace(/^>\s?/, ""), `q${i}`)}</blockquote>); i++; continue; }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(###?\s|\||\s*([-•]|\d+\.)\s|>)/.test(lines[i])) { para.push(lines[i]); i++; }
    out.push(<p key={`p${i}`}>{para.map((x, k) => <React.Fragment key={k}>{k ? <br /> : null}{inline(x, `p${i}${k}`)}</React.Fragment>)}</p>);
  }
  return <div className="space-y-2 text-[13.5px] leading-[1.55] text-[#1E293B]">{out}</div>;
}

/* ---------------------------------------------------------------- speech (the mic) */
function useSpeech(onText: (t: string, final: boolean) => void) {
  const [listening, setListening] = React.useState(false);
  const rec = React.useRef<any>(null);
  const supported = typeof window !== "undefined" && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  const toggle = () => {
    if (!supported) return false;
    if (listening) { rec.current?.stop(); return true; }
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const r = new SR();
    r.lang = navigator.language || "en-IN"; r.interimResults = true; r.continuous = false;
    r.onresult = (ev: any) => { const res = Array.from(ev.results as any[]); onText(res.map((x: any) => x[0].transcript).join(" "), res.every((x: any) => x.isFinal)); };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    rec.current = r; r.start(); setListening(true);
    return true;
  };
  React.useEffect(() => () => rec.current?.stop?.(), []);
  return { listening, toggle, supported };
}

/* ---------------------------------------------------------------- the launcher */
export function ZenoLauncher() {
  const open = useZeno((s) => s.open), setOpen = useZeno((s) => s.setOpen);
  if (open) return null;
  // Sizes as in the original: a 68px robot and a 90 × 46 bubble ("ZENO" 14px bold over "Quick Help" 12px)
  return (
    <div className="group fixed bottom-5 right-5 z-[55] flex flex-col items-center print:hidden sm:bottom-6 sm:right-6">
      <button onClick={() => setOpen(true)} tabIndex={-1} aria-hidden
        className="relative mb-[11px] flex h-[46px] w-[90px] flex-col items-center justify-center rounded-[11px] bg-[#20293A] text-white shadow-[0_4px_12px_rgba(15,23,42,0.18)]">
        <span className="text-[14px] font-bold leading-[16px] tracking-[0.04em]">ZENO</span>
        <span className="text-[12px] font-normal leading-[15px]">Quick Help</span>
        <span className="absolute -bottom-[7px] left-1/2 h-0 w-0 -translate-x-1/2 border-x-[7.5px] border-t-[8px] border-x-transparent border-t-[#20293A]" />
      </button>
      <button onClick={() => setOpen(true)} aria-label="Open ZENO Quick Help, your school assistant"
        className="rounded-full transition-transform duration-200 hover:scale-[1.05] active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#3B5BFF]">
        <ZenoAvatar size={68} />
      </button>
    </div>
  );
}

/* ---------------------------------------------------------------- the panel */
export function ZenoPanel() {
  const open = useZeno((s) => s.open), setOpen = useZeno((s) => s.setOpen);
  const route = useApp((s) => s.route);
  const crumbs = useApp((s) => s.crumbs);
  const navigate = useApp((s) => s.navigate);
  const [view, setView] = React.useState<"chat" | "history" | "usage">("chat");
  const [chatId, setChatId] = React.useState<number | null>(null);
  const [msgs, setMsgs] = React.useState<Msg[]>([]);
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [file, setFile] = React.useState<{ name: string; type: string; text: string } | null>(null);
  const [note, setNote] = React.useState<string | null>(null);
  const [meta, setMeta] = React.useState<{ suggestions: string[]; engine: { mode: string; label: string }; leadership: boolean; cc_agent?: boolean } | null>(null);
  const scroller = React.useRef<HTMLDivElement>(null);
  const input = React.useRef<HTMLInputElement>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const speech = useSpeech((t, final) => { setText(t); if (final) setTimeout(() => input.current?.focus(), 0); });
  const user = useApp((s) => s.user);
  const [step, setStep] = React.useState<string | null>(null);
  const [, bump] = React.useReducer((x: number) => x + 1, 0);
  // The AI Command Centre engine — the same one the AI Center page runs: it reads the school's records
  // through the app's own store, asks for anything missing, previews every change and waits for approval.
  const eng = React.useRef<{ cc: any; agent: any } | null>(null);
  const lastCc = React.useRef<any>(null);   // the engine's last reply: a list it may refine, or a question it asked
  const engP = React.useRef<Promise<{ cc: any; agent: any }> | null>(null);
  React.useEffect(() => { eng.current = null; engP.current = null; }, [user?.id]);
  const engine = React.useCallback(() => {
    if (!engP.current) engP.current = (async () => {
      const [core, ag, st] = await Promise.all([import("@/learnx-cc/src/cc-core.js"), import("@/learnx-cc/src/cc-agent.js"), import("@/learnx-cc/learnx-store.js")]);
      const me: any = await (st as any).learnxMe().catch(() => null);
      const id = me?.id ?? (user ? String(user.id) : undefined);
      const cc = (core as any).createCommandCentre({ store: (st as any).learnxStore, userId: id });
      await cc.boot(id);
      // the agent route needs the sign-in token like every other call (the key stays on the server)
      const token = localStorage.getItem("learnx_token");
      // the AI agent only when the server has one; otherwise the Command Centre's built-in planner
      const m: any = await api<any>("/api/zeno/meta").catch(() => null);
      const llm = m?.cc_agent ? (ag as any).serverLLM("/api/v1/cc13/agent", { model: "GLM", headers: token ? { authorization: `Bearer ${token}` } : {} }) : null;
      const agent = (ag as any).createAgent({ cc, llm });
      eng.current = { cc, agent };
      return eng.current;
    })().catch((e) => { engP.current = null; throw e; });
    return engP.current;
  }, [user]);
  React.useEffect(() => { if (open) engine().catch(() => {}); }, [open, engine]);
  const openTarget = (o: any) => {
    if (!o) return;
    if (o.module) navigate(o.module, o.view, o.params, o.label);
    else navigate("academics", "exams", { ...(o.classId != null ? { class: o.classId } : {}), ...(o.sheetId != null ? { sheet: o.sheetId } : {}), ...(o.tab != null ? { tab: o.tab } : {}) }, "Examinations · Marks entry & report cards");
    if (window.innerWidth < 1024) setOpen(false);
  };

  React.useEffect(() => { if (open && !meta) api<any>("/api/zeno/meta").then(setMeta).catch(() => setMeta({ suggestions: [], engine: { mode: "builtin", label: "" }, leadership: false })); }, [open, meta]);
  React.useEffect(() => { if (open && view === "chat") setTimeout(() => input.current?.focus(), 60); }, [open, view]);
  React.useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); }, [msgs, busy]);
  React.useEffect(() => { if (note) { const t = setTimeout(() => setNote(null), 4000); return () => clearTimeout(t); } }, [note]);
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("[data-zeno-modal]")) setOpen(false); };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  const newChat = () => { setChatId(null); setMsgs([]); setText(""); setFile(null); setView("chat"); lastCc.current = null; const E = eng.current; if (E) { E.agent?.reset?.(); E.cc.boot(E.cc.user?.id).catch(() => {}); } };
  const openChat = async (id: number) => {
    setView("chat"); setChatId(id); setMsgs([]); setBusy(true);
    try { const r = await api<any>(`/api/zeno/chats/${id}`); setMsgs(r.messages); } catch (e: any) { setNote(e.message); } finally { setBusy(false); }
  };
  const askZeno = async (question: string, att: typeof file, tempId: string, shown?: string, corrected?: boolean) => {
    const r = await api<any>("/api/zeno/ask", { method: "POST", body: JSON.stringify({ chat_id: chatId, text: question, shown: shown || undefined, corrected: !!corrected, attachment: att, page: { module: route.module, view: route.view, label: crumbs?.[crumbs.length - 1]?.label } }) });
    setChatId(r.chat_id);
    setMsgs((m) => [...m.filter((x) => x.id !== tempId), r.question, r.answer]);
  };
  const ask = async (q?: string) => {
    const question = (q ?? text).trim();
    if ((!question && !file) || busy) return;
    const tempId = `t${Date.now()}`;
    setMsgs((m) => [...m, { id: tempId, role: "user", content: question || `(attached ${file?.name})`, attachment: file ? { name: file.name } : null }]);
    setText(""); setBusy(true); setStep(null);
    const att = file; setFile(null);
    try {
      // Staff leave decisions, notice drafts, events, birthdays and files are ZENO's own tools;
      // everything else goes to the AI Command Centre engine.
      // A correction re-asks the earlier question the way the person meant it.
      let q = question, corrected = false;
      if (!att && CORRECTION.test(question)) {
        const prevQ = [...msgs].reverse().find((x) => x.role === "user" && x.id !== tempId && !CORRECTION.test(x.content))?.content;
        const { want, notWant } = correctionOf(question);
        if (want && prevQ) {
          let base = prevQ;
          if (notWant) for (const w of notWant.split(/\s+/).filter((x) => x.length > 2)) base = base.replace(new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "ig"), " ");
          q = `${want} ${base}`.replace(/\s+/g, " ").trim(); corrected = true;
        } else if (want) { q = want; corrected = true; }
        else return await askZeno(question, att, tempId);
        lastCc.current = null;
        const E0 = eng.current; if (E0) await E0.cc.boot(E0.cc.user?.id).catch(() => {});
      }
      if (att || ZENO_OWN.test(q) || GREET.test(q)) return await askZeno(q, att, tempId, corrected ? question : undefined, corrected);
      let E: { cc: any; agent: any } | null = null;
      try { E = await engine(); } catch { E = null; }
      if (!E) return await askZeno(q, att, tempId, corrected ? question : undefined, corrected);
      setStep("Checking the school records…");
      // A list can be refined ("only girls", "with phone numbers"); any other new question starts fresh,
      // so it is never read as a filter on the previous list.
      const lc = lastCc.current;
      if (lc && lc.kind !== "question" && lc.command === "find" && !REFINE.test(question)) { await E.cc.boot(E.cc.user?.id); lastCc.current = null; }
      const r = await E.agent.ask(q, { onStep: (t: string) => setStep(t) });
      lastCc.current = (r?.parts?.length ? r.parts[r.parts.length - 1] : r) || null;
      // not understood, or an exam/score-sheet reply to a question that wasn't about exams → ZENO answers
      if (r?.kind === "suggest" || offTopic(r, q) || (r?.agent && (r.parts || []).length && (r.parts || []).every((x: any) => offTopic(x, q) || x.kind === "suggest"))) {
        lastCc.current = null; await E.cc.boot(E.cc.user?.id).catch(() => {});
        return await askZeno(q, att, tempId, corrected ? question : undefined, corrected);
      }
      const replies = [r, ...(r?.parts || [])].map((x: any, i: number) => (i === 0 && corrected ? { ...x, corrected: true } : x));
      const res = await api<any>("/api/zeno/cc", { method: "POST", body: JSON.stringify({ chat_id: chatId, text: question, replies }) });
      setChatId(res.chat_id);
      setMsgs((m) => [...m.filter((x) => x.id !== tempId), res.question, ...res.answers]);
      if (r?.autoOpen && r.open?.module) setTimeout(() => openTarget(r.open), 450);
    } catch (e: any) {
      setMsgs((m) => [...m, { id: `e${Date.now()}`, role: "assistant", content: `Sorry — I couldn't answer that just now (${e.message}). Please try again.` }]);
    } finally { setBusy(false); setStep(null); }
  };
  /** Approve, cancel or undo a Command Centre preview: the engine runs, verifies and records proof. */
  const ccAct = async (m: Msg, what: "approve" | "cancel" | "undo") => {
    const E = eng.current; if (!E || busy) return;
    const r = m.cc;
    setBusy(true); setStep(what === "approve" ? "Running and verifying…" : null);
    setMsgs((list) => list.map((x) => (x.id === m.id ? { ...x, cc: { ...x.cc, ...(what === "undo" ? { undone: true } : { status: "closed", decision: what }) } } : x)));
    try {
      const d = what === "approve" ? await E.cc.approve(r.planId) : what === "cancel" ? await E.cc.cancel(r.planId) : await E.cc.undo(r.run_no);
      const res = await api<any>("/api/zeno/cc", { method: "POST", body: JSON.stringify({ chat_id: chatId, replies: [d], close: what === "undo" || typeof m.id !== "number" ? null : { message_id: m.id, decision: what } }) });
      setMsgs((list) => [...list, ...res.answers]);
    } catch (e: any) {
      setMsgs((list) => [...list, { id: `e${Date.now()}`, role: "assistant", content: `That didn't go through (${e.message}). Nothing was changed.` }]);
    } finally { setBusy(false); setStep(null); bump(); }
  };
  const ccFile = async (make: any) => {
    const E = await engine();
    const f = await E.cc.file(make);
    const url = URL.createObjectURL(new Blob([f.bytes], { type: f.mime }));
    const a = document.createElement("a"); a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  const isLive = (r: any) => !!r?.planId && !!eng.current?.cc?.pending?.().some((p: any) => p.id === r.planId);
  const act = async (m: Msg, a: Act, extra: { cancel?: boolean; note?: string; edit?: any }) => {
    const r = await api<any>("/api/zeno/actions", { method: "POST", body: JSON.stringify({ message_id: m.id, action_id: a.id, ...extra }) });
    setMsgs((list) => { const next = list.map((x) => (x.id === m.id ? r.message : x)); return r.followup ? [...next, r.followup] : next; });
  };
  const go = (n: any) => { if (!n) return; navigate(n.module, n.view, n.params, n.label); if (window.innerWidth < 1024) setOpen(false); };
  const pickFile = (f?: File | null) => {
    if (!f) return;
    if (f.size > 1024 * 1024) { setNote("That file is over 1 MB — attach a smaller text or CSV file."); return; }
    const isText = /^text\//.test(f.type) || /\.(csv|tsv|txt|md|json)$/i.test(f.name);
    if (!isText) { setFile({ name: f.name, type: f.type, text: "" }); return; }
    const rd = new FileReader();
    rd.onload = () => setFile({ name: f.name, type: f.type, text: String(rd.result || "") });
    rd.readAsText(f);
  };

  if (!open) return null;
  return (
    <aside aria-label="ZENO — Intelligent School Assistant"
      className="fixed inset-y-0 right-0 z-[60] flex w-full flex-col border-l border-[#DDE2F2] bg-[linear-gradient(180deg,#F5F7FE_0%,#EEF1FB_100%)] shadow-[-12px_0_36px_rgba(30,42,120,0.12)] print:hidden sm:w-[420px]">
      {/* header */}
      {view === "chat" ? (
        <header className={cn("flex items-center gap-3 px-4 py-3.5 text-white", GRAD)}>
          <span className="rounded-full p-[3px] ring-2 ring-white/25"><ZenoAvatar size={46} glow={false} /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[17px] font-bold leading-tight tracking-[0.04em]">ZENO</div>
            <div className="text-[12.5px] leading-snug text-white/75">Intelligent School Assistant</div>
          </div>
          <HeadBtn label="New chat" onClick={newChat}><SquarePen className="h-[18px] w-[18px]" /></HeadBtn>
          <HeadBtn label="Usage" onClick={() => setView("usage")}><BarChart3 className="h-[18px] w-[18px]" /></HeadBtn>
          <HeadBtn label="Your chats" onClick={() => setView("history")}><History className="h-[18px] w-[18px]" /></HeadBtn>
          <HeadBtn label="Close" onClick={() => setOpen(false)}><X className="h-[18px] w-[18px]" /></HeadBtn>
        </header>
      ) : (
        <header className={cn("flex items-center gap-3 px-4 py-3.5 text-white", GRAD)}>
          <HeadBtn label="Back to chat" onClick={() => setView("chat")}><ArrowLeft className="h-[18px] w-[18px]" /></HeadBtn>
          <div className="min-w-0 flex-1">
            <div className="text-[16px] font-bold leading-tight">{view === "history" ? "Your chats" : "ZENO usage"}</div>
            <div className="text-[12.5px] text-white/75">{view === "history" ? "Only you can see these" : meta?.leadership ? "School-wide, this month" : "Your usage, this month"}</div>
          </div>
          <HeadBtn label="Close" onClick={() => setOpen(false)}><X className="h-[18px] w-[18px]" /></HeadBtn>
        </header>
      )}

      {view === "history" && <HistoryView current={chatId} onOpen={openChat} onDeleted={(id) => { if (id === chatId) { setChatId(null); setMsgs([]); } }} />}
      {view === "usage" && <UsageView />}

      {view === "chat" && (
        <>
          <div ref={scroller} className="flex-1 overflow-y-auto px-4 py-4">
            {!msgs.length && !busy ? (
              <div className="flex flex-col items-center px-2 pt-6 text-center">
                <ZenoAvatar size={72} />
                <h2 className="mt-3 text-[18px] font-bold text-[#0B1020]">How can I help?</h2>
                <p className="mt-2 text-[13px] leading-relaxed text-[#475569]">Ask ZENO about your school, draft a notice, or plan something. Any change it proposes only happens after you confirm. You can also attach a file or tap the mic.</p>
                <div className="mt-4 w-full space-y-2.5">
                  {(meta?.suggestions || []).map((s) => (
                    <button key={s} onClick={() => ask(s)} className="block w-full rounded-xl border border-[#D7DDF0] bg-white px-3.5 py-2.5 text-left text-[13px] font-medium text-[#1E2A4A] shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:border-[#4F6BEF] hover:text-[#2343C9]">{s}</button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-3.5">
                {msgs.map((m) => m.role === "user"
                  ? <UserBubble key={m.id} m={m} />
                  : m.cc ? <CcCard key={m.id} r={m.cc} live={isLive(m.cc)} busy={busy} onSay={ask} onOpen={openTarget} onFile={ccFile}
                    onApprove={() => ccAct(m, "approve")} onCancel={() => ccAct(m, "cancel")} onUndo={() => ccAct(m, "undo")} />
                  : <AnswerBubble key={m.id} m={m} onGo={go} onAsk={ask} onAct={act} />)}
                {busy && (
                  <div className="inline-flex items-center gap-1.5 rounded-2xl border border-[#E3E7F3] bg-white px-4 py-3 shadow-sm" aria-label="ZENO is thinking">
                    {[0, 1, 2].map((k) => <span key={k} className="h-2 w-2 animate-bounce rounded-full bg-[#5B6CF0]" style={{ animationDelay: `${k * 140}ms` }} />)}
                    {step && <span className="ml-1.5 text-[12px] text-[#64748B]">{step}</span>}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* composer */}
          <div className="border-t border-[#E1E5F2] bg-white/70 px-3 pb-3 pt-2.5 backdrop-blur">
            {note && <div role="status" className="mb-2 rounded-lg bg-amber-50 px-3 py-1.5 text-[12px] font-medium text-amber-800">{note}</div>}
            {file && (
              <div className="mb-2 inline-flex max-w-full items-center gap-2 rounded-lg border border-[#D7DDF0] bg-white px-2.5 py-1 text-[12px] text-[#334155]">
                <FileText className="h-3.5 w-3.5 shrink-0 text-[#4F46E5]" /><span className="truncate">{file.name}</span>
                <button aria-label="Remove file" onClick={() => setFile(null)} className="rounded p-0.5 hover:bg-slate-100"><X className="h-3 w-3" /></button>
              </div>
            )}
            <form onSubmit={(e) => { e.preventDefault(); ask(); }} className="flex items-center gap-2">
              <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,.md,.json,text/*" className="hidden" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
              <IconBtn label="Attach a file" onClick={() => fileRef.current?.click()}><Paperclip className="h-[18px] w-[18px]" /></IconBtn>
              <input ref={input} value={text} onChange={(e) => setText(e.target.value)} placeholder={speech.listening ? "Listening…" : "Ask ZENO..."} aria-label="Ask ZENO"
                className="h-11 min-w-0 flex-1 rounded-full border border-[#D3D9EC] bg-white px-4 text-[14px] text-[#0B1020] outline-none transition-colors placeholder:text-[#94A3B8] focus:border-[#5468EC] focus:ring-2 focus:ring-[#5468EC]/15" />
              <IconBtn label={speech.listening ? "Stop listening" : "Speak"} active={speech.listening}
                onClick={() => { if (!speech.toggle()) setNote("Voice input isn't available in this browser — try Chrome or Edge."); }}>
                <Mic className="h-[18px] w-[18px]" />
              </IconBtn>
              <button type="submit" aria-label="Send" disabled={busy || (!text.trim() && !file)}
                className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white shadow-[0_4px_12px_rgba(79,70,229,0.35)] transition-all", BUBBLE, (busy || (!text.trim() && !file)) ? "opacity-45 shadow-none" : "hover:scale-105")}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-[17px] w-[17px] -translate-x-px translate-y-px" />}
              </button>
            </form>
          </div>
        </>
      )}
    </aside>
  );
}

function HeadBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return <button title={label} aria-label={label} onClick={onClick} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/95 transition-colors hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/70">{children}</button>;
}
function IconBtn({ label, onClick, children, active }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean }) {
  return <button type="button" title={label} aria-label={label} onClick={onClick}
    className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors", active ? "animate-pulse bg-rose-50 text-rose-600" : "text-[#475569] hover:bg-[#EEF1FA] hover:text-[#2343C9]")}>{children}</button>;
}

function UserBubble({ m }: { m: Msg }) {
  return (
    <div className="flex flex-col items-end gap-1">
      {m.attachment && <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#D7DDF0] bg-white px-2 py-1 text-[11.5px] text-[#475569]"><FileText className="h-3 w-3 text-[#4F46E5]" />{m.attachment.name}</span>}
      {!/^\(attached /.test(m.content) && <div className={cn("max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md px-4 py-2.5 text-[13.5px] leading-snug text-white shadow-[0_3px_10px_rgba(79,70,229,0.25)]", BUBBLE)}>{m.content}</div>}
    </div>
  );
}

function AnswerBubble({ m, onGo, onAsk, onAct }: { m: Msg; onGo: (n: any) => void; onAsk: (q: string) => void; onAct: (m: Msg, a: Act, x: any) => Promise<void> }) {
  const [copied, setCopied] = React.useState(false);
  const pending = (m.actions || []).filter((a) => a.status === "proposed");
  const settled = (m.actions || []).filter((a) => a.status !== "proposed" && a.status !== "superseded");
  const draft = m.draft && !(m.actions || []).some((a) => a.kind === "notice_publish" && a.status === "proposed") ? m.draft : null;
  return (
    <div className="flex flex-col items-start gap-2">
      <div className="max-w-[92%] rounded-2xl rounded-bl-md border border-[#E3E7F3] bg-white px-4 py-3 shadow-[0_2px_8px_rgba(30,42,120,0.06)]">
        <ZenoMarkdown text={m.content} />
        {draft && (
          <div className="mt-3 rounded-xl border border-[#E3E7F3] bg-[#F8F9FE] p-3">
            <div className="text-[13px] font-bold text-[#0B1020]">{draft.title}</div>
            <div className="mt-1.5 whitespace-pre-wrap text-[12.5px] leading-relaxed text-[#334155]">{draft.body}</div>
            <button onClick={() => { navigator.clipboard?.writeText(`${draft.title}\n\n${draft.body}`); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
              className="mt-2 inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#2343C9]">{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? "Copied" : "Copy"}</button>
          </div>
        )}
        {pending.length > 0 && <ActionCards m={m} actions={pending} onAct={onAct} />}
        {settled.map((a) => (
          <div key={a.id} className={cn("mt-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11.5px] font-semibold", a.status === "done" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>
            {a.status === "done" ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}{a.status === "done" ? "Confirmed" : a.status === "stale" ? "Already decided" : "Cancelled"}: {a.summary}
          </div>
        ))}
        {!!m.checked?.length && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {m.checked.map((c) => <span key={c} className="rounded-md bg-[#EEF2FF] px-2 py-0.5 text-[11px] font-medium text-[#3B4BA8]">Checked: {c}</span>)}
          </div>
        )}
      </div>
      {(!!m.links?.length || !!m.followups?.length) && (
        <div className="flex max-w-[92%] flex-wrap gap-1.5">
          {(m.links || []).map((l) => (
            <button key={l.label} onClick={() => onGo(l.nav)} className="inline-flex items-center gap-1 rounded-full border border-[#D7DDF0] bg-white px-2.5 py-1 text-[11.5px] font-semibold text-[#2343C9] hover:border-[#4F6BEF]">{l.label}<ArrowRight className="h-3 w-3" /></button>
          ))}
          {(m.followups || []).map((f) => (
            <button key={f} onClick={() => onAsk(f)} className="rounded-full border border-[#D7DDF0] bg-white px-2.5 py-1 text-left text-[11.5px] font-medium text-[#334155] hover:border-[#4F6BEF] hover:text-[#2343C9]">{f}</button>
          ))}
        </div>
      )}
    </div>
  );
}

const ZENO_OWN = /\b(leaves?|notices?|circulars?|announce\w*|draft|holidays?|events?|birthdays?|staff\s+(attendance|present|absent|on\s+leave)|teachers?\s+(present|absent|on\s+leave)|needs?\s+(my\s+)?attention|my\s+day|time\s*-?\s*tables?|timetables?|schedules?|date\s*sheets?|(upcoming|next)\s+(exams?|tests?)|periods?|who\s+(teaches|takes|handles)|which\s+teacher|class\s*teacher|subject\s+teacher)\b/i;
// "no, I said timetable not exam sheet", "I meant …", "that's wrong"
const CORRECTION = /^\s*(no+\b|nope\b|wrong\b|incorrect\b|that'?s\s+(wrong|not|incorrect)|this\s+is\s+(wrong|not)|not\s+(that|this|what)\b|i\s+(said|meant|asked|wanted|want)\b)/i;
function correctionOf(text: string): { want: string | null; notWant: string | null } {
  const t = text.trim().replace(/[.!?]+$/, "");
  const m = t.match(/\bi\s+(?:said|meant|asked(?:\s+(?:for|about))?|wanted|want)\s+(?:the\s+|a\s+|for\s+)?(.+?)(?:\s*,?\s*(?:and\s+|but\s+)?not\s+(?:the\s+|a\s+)?(.+))?$/i)
    || t.match(/^\s*no+[,.!\s]+(?:i\s+(?:said|meant)\s+)?(?:the\s+)?(.+?)(?:\s*,?\s*not\s+(?:the\s+)?(.+))?$/i);
  if (m && m[1] && !/^(wrong|that|this|it)$/i.test(m[1].trim())) return { want: m[1].trim(), notWant: m[2]?.trim() || null };
  const n = t.match(/\bnot\s+(?:the\s+)?(.+?)\s*[,;-]+\s*(?:i\s+(?:want|meant|said)\s+)?(?:the\s+)?(.+)$/i);
  if (n) return { want: n[2].trim(), notWant: n[1].trim() };
  return { want: null, notWant: null };
}
// exam / score-sheet replies only when the person asked about exams or marks
const EXAM_CMD = /^(exam_|score_sheet|enter_scores|add_remark|broadsheet|student_result|generate_report_cards|publish_report_cards|report_card_formats|configure_report_card|set_term_dates|close_term|General sheet)/;
const EXAM_WORDS = /\b(exams?|examinations?|marks?|scores?|score\s*sheets?|results?|report\s*cards?|broadsheets?|terms?|tests?|assessments?|ca\s*[12]|grading|promot\w*|remarks?|publish\w*|papers?)\b/i;
const offTopic = (r: any, q: string) => !!r && !EXAM_WORDS.test(q) && (EXAM_CMD.test(String(r.command || "")) || (r.kind === "question" && /score sheet|marks|report card|broadsheet|exam/i.test(String(r.title || ""))));
const REFINE = /^\s*(only|just|with|without|and|also|sort(ed)?|order(ed)?|by|top|bottom|show only|but|now|same|alphabetical|filter)\b/i;
const GREET = /^\s*(hi+|hello|hey|namaste|good\s+(morning|afternoon|evening)|thanks?|thank\s+you|ok(ay)?)\b[\s!.?]*$/i;

/* ---------------------------------------------------------------- AI Command Centre replies */
const CC_KIND: Record<string, [string, string]> = {
  answer: ["Answer", "bg-[#EEF2FF] text-[#3346B8]"], question: ["One question", "bg-amber-50 text-amber-700"],
  plan: ["Needs your approval", "bg-violet-50 text-violet-700"], done: ["Done · saved & verified", "bg-emerald-50 text-emerald-700"],
  refuse: ["Not allowed", "bg-rose-50 text-rose-700"], suggest: ["Did you mean…", "bg-amber-50 text-amber-700"],
  error: ["Problem", "bg-rose-50 text-rose-700"], note: ["Note", "bg-slate-100 text-slate-600"],
};
const colLabel = (k: string) => String(k).replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const docsOf = (r: any): { title: string; html: string }[] => (r?.docs?.length ? r.docs : r?.doc ? [{ title: `Preview · ${r.title || "document"}`, html: r.doc }] : []);
function openDoc(d: { html: string }, print = false) {
  const w = window.open(URL.createObjectURL(new Blob([d.html], { type: "text/html" })), "_blank");
  if (print && w) w.addEventListener("load", () => setTimeout(() => w.print(), 200));
}
function CcCard({ r, live, busy, onSay, onOpen, onFile, onApprove, onCancel, onUndo }: {
  r: any; live: boolean; busy: boolean; onSay: (t: string) => void; onOpen: (o: any) => void; onFile: (make: any) => Promise<void>;
  onApprove: () => void; onCancel: () => void; onUndo: () => void;
}) {
  const [all, setAll] = React.useState(false);
  const [fileBusy, setFileBusy] = React.useState<number | null>(null);
  const [allOpts, setAllOpts] = React.useState(false);
  const [kind, kindCls] = CC_KIND[r.kind] || CC_KIND.answer;
  const u = r.understood || {};
  const docs = docsOf(r);
  const rows: any[] = r.table?.rows || [];
  const shown = all ? rows : rows.slice(0, 8);
  const chartMax = Math.max(...(r.chart?.values || [0]), 1);
  const decided = r.status === "closed";
  const Btn = ({ children, onClick, tone, disabled }: { children: React.ReactNode; onClick: () => void; tone?: "p" | "o"; disabled?: boolean }) => (
    <button disabled={disabled} onClick={onClick}
      className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold transition-colors disabled:opacity-50",
        tone === "p" ? "bg-[#2343C9] text-white hover:bg-[#1C37A8]" : "border border-[#D3D9EC] bg-white text-[#334155] hover:border-[#4F6BEF] hover:text-[#2343C9]")}>{children}</button>
  );
  return (
    <div className="flex flex-col items-start gap-2">
      <div className="w-full max-w-[96%] rounded-2xl rounded-bl-md border border-[#E3E7F3] bg-white px-4 py-3 shadow-[0_2px_8px_rgba(30,42,120,0.06)]" data-cc-kind={r.kind}>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={cn("rounded-md px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.05em]", kindCls)}>{kind}{r.workflow ? " · workflow" : ""}</span>
          {r.agent && <span className="rounded-md bg-[linear-gradient(90deg,#EEF2FF,#F3E8FF)] px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.05em] text-[#5B3FD1]">✦ AI agent</span>}
        </div>
        {(u.chips?.length || u.corrections?.length || u.followOn || u.hinglish) ? (
          <div className="mt-2 flex flex-wrap items-center gap-1 text-[11px] text-[#64748B]">
            <span>I understood:</span>
            {(u.chips || []).map(([a, b]: [string, string], i: number) => <span key={i} className="rounded-md bg-[#F1F4FB] px-1.5 py-0.5">{a} <b className="text-[#1E293B]">{b}</b></span>)}
            {(u.corrections || []).map(([a, b]: [string, string], i: number) => <span key={`c${i}`} className="rounded-md bg-amber-50 px-1.5 py-0.5 text-amber-800">read “{a}” as <b>{b}</b></span>)}
            {u.hinglish && <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-amber-800">understood your Hinglish</span>}
            {u.followOn && <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-amber-800">same question as before</span>}
          </div>
        ) : null}
        {r.corrected && <p className="mt-2 text-[12.5px] font-medium text-[#475569]">Sorry about that — here is what you asked for.</p>}
        {r.title && <h3 className="mt-2 text-[14px] font-bold text-[#0B1020]">{r.title}</h3>}
        {r.headline && <div className="mt-1 text-[18px] font-bold tabular-nums text-[#2343C9]">{r.headline}</div>}
        {r.question && <p className="mt-1.5 text-[13.5px] font-semibold text-[#1E293B]">{r.question}</p>}
        {r.summary && <p className="mt-1.5 whitespace-pre-line text-[13.5px] leading-[1.55] text-[#1E293B]">{r.summary}</p>}
        {!!r.trace?.length && (
          <details className="mt-2 rounded-lg bg-[#F8F9FE] px-2.5 py-1.5 text-[12px] text-[#475569]">
            <summary className="cursor-pointer font-semibold text-[#5B3FD1]">✦ How I did it · {r.trace.length} step{r.trace.length > 1 ? "s" : ""}</summary>
            <ol className="mt-1 list-decimal space-y-0.5 pl-4">{r.trace.map((t: any, i: number) => <li key={i}><code className="text-[11px]">{t.tool}</code> {t.summary}</li>)}</ol>
          </details>
        )}
        {!!r.fields?.length && (
          <div className="mt-2.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg bg-[#F8F9FE] p-2.5 text-[12.5px]">
            {r.fields.map(([a, b]: [string, any], i: number) => <React.Fragment key={i}><span className="text-[#64748B]">{a}</span><b className="min-w-0 break-words text-[#0B1020]">{String(b ?? "")}</b></React.Fragment>)}
          </div>
        )}
        {!!r.tiles?.length && (
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {r.tiles.map((t: any, i: number) => (
              <div key={i} className={cn("rounded-xl border px-3 py-2", t.tone === "bad" || t.tone === "red" ? "border-rose-100 bg-rose-50/60" : t.tone === "good" || t.tone === "green" ? "border-emerald-100 bg-emerald-50/60" : "border-[#E3E7F3] bg-[#F8F9FE]")}>
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">{t.label}</div>
                <div className="mt-0.5 text-[15px] font-bold tabular-nums text-[#0B1020]">{String(t.value)}</div>
                {t.sub && <div className="text-[11px] text-[#64748B]">{t.sub}</div>}
              </div>
            ))}
          </div>
        )}
        {!!r.chart?.values?.length && (
          <div className="mt-3">
            <div className="flex h-24 items-end gap-1" role="img" aria-label="chart">
              {r.chart.values.map((v: number, i: number) => <div key={i} title={`${r.chart.labels[i]}: ${v}`} className="min-w-0 flex-1 rounded-t bg-[linear-gradient(180deg,#5B6CF0,#2343C9)]" style={{ height: `${Math.max(3, (v * 100) / chartMax)}%` }} />)}
            </div>
            <div className="mt-1 flex gap-1 text-[9.5px] text-[#64748B]">{r.chart.labels.map((l: string, i: number) => <span key={i} className="min-w-0 flex-1 truncate text-center">{l}</span>)}</div>
          </div>
        )}
        {!!r.insights?.length && <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[12.5px] text-[#334155] marker:text-[#94A3B8]">{r.insights.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>}
        {!!rows.length && (
          <div className="mt-2.5">
            <div className="-mx-1 max-h-[340px] overflow-auto rounded-lg border border-[#EEF1F7]">
              <table className="w-full border-collapse text-[12px]">
                <thead className="sticky top-0 bg-[#F8F9FE]"><tr>{r.table.columns.map((c: string) => <th key={c} className="whitespace-nowrap border-b border-[#E3E7F3] px-2 py-1.5 text-left font-semibold text-[#64748B]">{colLabel(c)}</th>)}</tr></thead>
                <tbody>{shown.map((row: any, i: number) => <tr key={i} className="odd:bg-white even:bg-[#FBFCFE]">{r.table.columns.map((c: string) => <td key={c} className="whitespace-nowrap border-b border-[#F1F3F9] px-2 py-1.5 align-top">{String(row[c] ?? "")}</td>)}</tr>)}</tbody>
              </table>
            </div>
            {rows.length > 8 && <button onClick={() => setAll(!all)} className="mt-1.5 text-[12px] font-semibold text-[#2343C9]">{all ? "Show fewer" : `Show all ${rows.length} rows`}</button>}
          </div>
        )}
        {r.kind === "plan" && (
          <div className="mt-2.5 space-y-1 text-[12px]">
            {(r.checks?.errors || []).map((x: string, i: number) => <div key={i} className="rounded-md bg-rose-50 px-2 py-1 font-medium text-rose-700">✖ {x}</div>)}
            {(r.checks?.warnings || []).map((x: string, i: number) => <div key={i} className="rounded-md bg-amber-50 px-2 py-1 font-medium text-amber-800">⚠ {x}</div>)}
            {!r.checks?.errors?.length && <div className="rounded-md bg-emerald-50 px-2 py-1 font-medium text-emerald-700">✓ Checks passed. {(r.effects || []).join(" · ")}</div>}
          </div>
        )}
        {!!r.options?.length && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {(allOpts || r.options.length <= 14 ? r.options : r.options.slice(0, 12)).map((o: any, i: number) => <button key={i} disabled={busy} onClick={() => onSay(String(r.kind === "suggest" ? o.value : o.label))} className="rounded-full border border-[#D7DDF0] bg-white px-2.5 py-1 text-[12px] font-medium text-[#334155] hover:border-[#4F6BEF] hover:text-[#2343C9]">{o.label}</button>)}
            {r.options.length > 14 && <button onClick={() => setAllOpts(!allOpts)} className="rounded-full px-2.5 py-1 text-[12px] font-semibold text-[#2343C9]">{allOpts ? "Show fewer" : `Show all ${r.options.length}`}</button>}
          </div>
        )}
        {(r.kind === "plan" || r.open || docs.length || r.files?.length || r.kind === "done") && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {r.kind === "plan" && !decided && live && <>
              <Btn tone="p" disabled={!r.canApprove || busy} onClick={onApprove}><Check className="h-3.5 w-3.5" />Approve &amp; run</Btn>
              <Btn disabled={busy} onClick={onCancel}>Cancel</Btn>
            </>}
            {r.kind === "plan" && decided && <span className={cn("rounded-md px-2 py-1 text-[11.5px] font-semibold", r.decision === "approve" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>{r.decision === "approve" ? "Approved" : "Cancelled — nothing was saved"}</span>}
            {r.kind === "plan" && !decided && !live && <span className="rounded-md bg-slate-100 px-2 py-1 text-[11.5px] font-semibold text-slate-500">This preview has expired — ask again to redo it</span>}
            {r.open && <Btn tone="o" onClick={() => onOpen(r.open)}>↗ {r.open.module ? `Open ${r.open.label || "screen"}` : r.open.view === "sheet" ? "Open score sheet" : "Open Examinations workspace"}</Btn>}
            {docs.slice(0, 3).map((d, i) => <Btn key={i} onClick={() => openDoc(d)}><FileText className="h-3.5 w-3.5" />{r.kind === "plan" ? "Preview document" : docs.length > 1 ? d.title : "Open document"}</Btn>)}
            {r.kind === "done" && docs.length > 0 && <Btn onClick={() => openDoc(docs[0], true)}>🖨 Print</Btn>}
            {(r.files || []).map((f: any, j: number) => <Btn key={j} disabled={fileBusy === j} onClick={async () => { setFileBusy(j); try { await onFile(f.make); } finally { setFileBusy(null); } }}>{fileBusy === j ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "⬇"} {f.label}</Btn>)}
            {r.kind === "done" && r.canUndo && !r.undone && <Btn disabled={busy} onClick={onUndo}>↶ Undo</Btn>}
          </div>
        )}
        {r.kind === "done" && r.proof && (
          <div className="mt-2.5 rounded-lg bg-[#F8F9FE] px-2.5 py-1.5 text-[11px] leading-relaxed text-[#64748B]">
            Proof: <b className="text-[#334155]">{r.proof.run_no}</b> · asked by {r.proof.by} · approved by {r.proof.approved_by} · {r.verified ? "verified ✓" : "check needed"} · sha-256 {r.proof.hash}
          </div>
        )}
      </div>
      {!!r.next?.length && (
        <div className="flex max-w-[96%] flex-wrap gap-1.5">
          {r.next.map((n: string) => <button key={n} disabled={busy} onClick={() => onSay(n)} className="rounded-full border border-[#D7DDF0] bg-white px-2.5 py-1 text-left text-[11.5px] font-medium text-[#334155] hover:border-[#4F6BEF] hover:text-[#2343C9]">{n}</button>)}
        </div>
      )}
    </div>
  );
}

/** Confirm cards: one click picks the change, a second confirms it (with a reason or edits when needed). */
function ActionCards({ m, actions, onAct }: { m: Msg; actions: Act[]; onAct: (m: Msg, a: Act, x: any) => Promise<void> }) {
  const [picked, setPicked] = React.useState<Act | null>(actions.length === 1 ? actions[0] : null);
  // once a change is confirmed (or another one replaces it) its card goes away
  const sel = picked ? actions.find((a) => a.id === picked.id) || null : null;
  const setSel = setPicked;
  const [reason, setReason] = React.useState("");
  const [title, setTitle] = React.useState(sel?.args?.title || "");
  const [body, setBody] = React.useState(sel?.args?.body || "");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => { setTitle(sel?.args?.title || ""); setBody(sel?.args?.body || ""); setReason(""); setErr(null); }, [sel?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (extra: any) => {
    if (!sel) return;
    setBusy(true); setErr(null);
    try { await onAct(m, sel, extra); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="mt-3 space-y-2">
      {actions.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {actions.map((a) => (
            <button key={a.id} onClick={() => setSel(a)} aria-pressed={sel?.id === a.id}
              className={cn("rounded-lg border px-2.5 py-1 text-[12px] font-semibold transition-colors",
                sel?.id === a.id ? "border-[#2343C9] bg-[#2343C9] text-white" : a.tone === "bad" ? "border-rose-200 bg-white text-rose-700 hover:bg-rose-50" : "border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50")}>{a.label}</button>
          ))}
        </div>
      )}
      {sel && (
        <div className="rounded-xl border border-[#D7DDF0] bg-[#F8F9FE] p-3">
          <div className="text-[12.5px] font-semibold text-[#0B1020]">{sel.summary}?</div>
          {sel.kind === "notice_publish" && (
            <div className="mt-2 space-y-2">
              <input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Notice title" className="h-9 w-full rounded-lg border border-[#D3D9EC] bg-white px-3 text-[13px] font-semibold outline-none focus:border-[#5468EC]" />
              <textarea value={body} onChange={(e) => setBody(e.target.value)} aria-label="Notice text" rows={8} className="w-full resize-y rounded-lg border border-[#D3D9EC] bg-white px-3 py-2 text-[12.5px] leading-relaxed outline-none focus:border-[#5468EC]" />
            </div>
          )}
          {sel.needsNote && <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (shared with the staff member)" aria-label="Reason" className="mt-2 h-9 w-full rounded-lg border border-[#D3D9EC] bg-white px-3 text-[12.5px] outline-none focus:border-[#5468EC]" />}
          {err && <div className="mt-2 text-[12px] font-medium text-rose-600">{err}</div>}
          <div className="mt-2.5 flex items-center gap-2">
            <button disabled={busy} onClick={() => run(sel.kind === "notice_publish" ? { edit: { title, body } } : { note: reason })}
              className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold text-white disabled:opacity-60", sel.tone === "bad" ? "bg-rose-600 hover:bg-rose-700" : "bg-[#2343C9] hover:bg-[#1C37A8]")}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}{sel.kind === "notice_publish" ? "Publish" : "Confirm"}
            </button>
            <button disabled={busy} onClick={() => (actions.length > 1 ? setSel(null) : run({ cancel: true }))} className="h-8 rounded-lg border border-[#D3D9EC] bg-white px-3 text-[12.5px] font-semibold text-[#334155] hover:bg-slate-50">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- your chats */
const dmy = (s: string) => { const d = new Date(String(s).replace(" ", "T") + "Z"); return isNaN(+d) ? s : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }); };
function HistoryView({ current, onOpen, onDeleted }: { current: number | null; onOpen: (id: number) => void; onDeleted: (id: number) => void }) {
  const [chats, setChats] = React.useState<Chat[] | null>(null);
  const [del, setDel] = React.useState<Chat | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const load = React.useCallback(() => api<any>("/api/zeno/chats").then((r) => setChats(r.chats)).catch((e) => setErr(e.message)), []);
  React.useEffect(() => { load(); }, [load]);
  const remove = async () => {
    if (!del) return;
    try { await api(`/api/zeno/chats/${del.id}`, { method: "DELETE" }); onDeleted(del.id); setChats((c) => (c || []).filter((x) => x.id !== del.id)); } catch (e: any) { setErr(e.message); }
    setDel(null);
  };
  return (
    <div className="flex-1 overflow-y-auto px-4 py-4">
      {err && <div className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-[12.5px] text-rose-700">{err}</div>}
      {!chats ? <div className="space-y-2.5">{[0, 1, 2].map((k) => <div key={k} className="h-[60px] animate-pulse rounded-xl bg-white/70" />)}</div>
        : !chats.length ? <div className="pt-10 text-center text-[13px] text-[#64748B]">No chats yet — ask ZENO something to start one.</div>
          : (
            <ul className="space-y-2.5">
              {chats.map((c) => (
                <li key={c.id} className="flex items-center gap-2">
                  <button onClick={() => onOpen(c.id)} className={cn("min-w-0 flex-1 rounded-xl border bg-white px-3.5 py-2.5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:border-[#4F6BEF]", c.id === current ? "border-[#4F6BEF]" : "border-[#DDE2F0]")}>
                    <div className="truncate text-[13.5px] font-semibold text-[#0B1020]">{c.title}</div>
                    <div className="mt-0.5 text-[12px] text-[#64748B]">{dmy(c.updated_at)} · {c.messages} message{c.messages === 1 ? "" : "s"}</div>
                  </button>
                  <button aria-label={`Delete “${c.title}”`} title="Delete chat" onClick={() => setDel(c)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#334155] transition-colors hover:bg-rose-50 hover:text-rose-600"><Trash2 className="h-[17px] w-[17px]" /></button>
                </li>
              ))}
            </ul>
          )}
      {del && (
        <div data-zeno-modal className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0B1020]/35 p-4" onClick={() => setDel(null)} onKeyDown={(e) => e.key === "Escape" && setDel(null)}>
          <div role="alertdialog" aria-modal aria-labelledby="zeno-del-t" className="w-full max-w-[380px] rounded-2xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 id="zeno-del-t" className="text-[16px] font-bold text-[#0B1020]">Delete this chat?</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#475569]">“{del.title}” and its messages will be permanently deleted.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button autoFocus onClick={() => setDel(null)} className="h-9 rounded-lg border border-[#D3D9EC] bg-white px-4 text-[13px] font-semibold text-[#334155] hover:bg-slate-50">Cancel</button>
              <button onClick={remove} className="h-9 rounded-lg bg-rose-600 px-4 text-[13px] font-semibold text-white hover:bg-rose-700">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- usage */
function UsageView() {
  const [u, setU] = React.useState<any>(null);
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => { api<any>("/api/zeno/usage").then(setU).catch((e) => setErr(e.message)); }, []);
  if (err) return <div className="p-4 text-[13px] text-rose-700">{err}</div>;
  if (!u) return <div className="p-4 text-[13px] text-[#64748B]">Loading...</div>;
  const p = u.allowance ? Math.min(100, (u.tokens / u.allowance) * 100) : 0;
  const n = (x: number) => Number(x || 0).toLocaleString("en-IN");
  const Rows = ({ title, rows }: { title: string; rows: { k: React.ReactNode; v: number }[] }) => (
    <section className="mt-5">
      <h3 className="text-[12.5px] font-bold text-[#0B1020]">{title}</h3>
      {rows.length ? (
        <ul className="mt-1">{rows.map((r, i) => <li key={i} className="flex items-center justify-between gap-3 border-b border-[#E3E7F3] py-2 text-[13px] text-[#334155] last:border-0"><span className="min-w-0 truncate">{r.k}</span><span className="font-semibold tabular-nums text-[#0B1020]">{n(r.v)}</span></li>)}</ul>
      ) : <p className="mt-1 text-[12.5px] text-[#94A3B8]">Nothing yet.</p>}
    </section>
  );
  return (
    <div className="flex-1 overflow-y-auto px-4 py-4">
      <h3 className="text-[12.5px] font-bold text-[#0B1020]">This month ({u.month})</h3>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#DDE3F5]"><div className={cn("h-full rounded-full", p > 90 ? "bg-rose-500" : BUBBLE)} style={{ width: `${Math.max(p, u.tokens ? 1.5 : 0)}%` }} /></div>
      <p className="mt-2 text-[13px] text-[#334155]">{n(u.tokens)} of {n(u.allowance)} tokens used ({Math.round(p)}%) · {n(u.questions)} question{u.questions === 1 ? "" : "s"}</p>
      <p className="mt-2 text-[12.5px] leading-relaxed text-[#64748B]">{u.scope === "school"
        ? `Staff other than leadership can use up to ${u.staff_share_pct}% of the school's allowance each.`
        : `You can use up to ${u.staff_share_pct}% of the school's monthly allowance (${n(u.school_allowance)} tokens).`}</p>
      <Rows title="By person" rows={(u.by_person || []).map((r: any) => ({ k: <>{r.name}{r.role ? <span className="text-[#64748B]"> · {String(r.role).toLowerCase()}</span> : null}</>, v: r.tokens }))} />
      <Rows title="By AI model" rows={(u.by_model || []).map((r: any) => ({ k: r.model, v: r.tokens }))} />
      <Rows title="Recent months" rows={(u.months || []).map((r: any) => ({ k: r.month, v: r.tokens }))} />
    </div>
  );
}

/** Mounted once in the app shell. */
export function Zeno() {
  return <><ZenoLauncher /><ZenoPanel /></>;
}
