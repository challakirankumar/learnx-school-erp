"use client";
// ZENO — Intelligent School Assistant. A robot in the bottom-right corner of every page ("ZENO ·
// Quick Help"); it opens a panel docked on the right that narrows the page instead of covering it.
// Header: new chat · usage · your chats · close. Chat: suggestions, answers from the school's own
// records with "Checked: …" chips, links to the right screen, and confirm cards for any change
// (approve leave, publish a notice) — nothing changes until the person confirms. Attach a text
// file or tap the mic to speak. Chats are private; usage is counted against the school allowance.
import * as React from "react";
import { create } from "zustand";
import { ArrowLeft, ArrowRight, BarChart3, CalendarClock, CalendarDays, Check, ChevronDown, ClipboardCheck, Copy, Database, FileText, GraduationCap, History, Loader2, Megaphone, MessageSquare, Mic, Paperclip, Plus, Search, Send, ShieldCheck, Sparkles, SquarePen, Trash2, Wallet, X } from "lucide-react";
import { api } from "@/lib/school/api";
import { money } from "@/lib/school/locale";
import { useApp } from "@/lib/school/store";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------- open / closed (shared with the app shell) */
export const useZeno = create<{ open: boolean; setOpen: (v: boolean) => void }>((set) => ({ open: false, setOpen: (open) => set({ open }) }));
export const ZENO_WIDTH = 420;

type Act = { id: string; kind: "leave_decide" | "notice_publish"; label: string; tone?: string; summary: string; person?: string; detail?: string; needsNote?: boolean; editable?: boolean; status: string; args: any };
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
const fmtMoney = (s: string) => s.replace(/\{\{m:(-?[\d.]+)\}\}/g, (_, v) => { const n = Number(v); return Math.abs(n) >= 1000 ? money(Math.round(n), 0) : money(n, n % 1 ? 2 : 0); });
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
  // The "ZENO · Quick Help" bubble greets for a few seconds, then shows only on hover so it never sits over page content.
  const [intro, setIntro] = React.useState(true);
  React.useEffect(() => { const t = setTimeout(() => setIntro(false), 6000); return () => clearTimeout(t); }, []);
  if (open) return null;
  // Sizes as in the original: a 68px robot and a 90 × 46 bubble ("ZENO" 14px bold over "Quick Help" 12px)
  return (
    <div className="group pointer-events-none fixed bottom-5 right-5 z-[55] flex flex-col items-center print:hidden sm:bottom-6 sm:right-6">
      <button onClick={() => setOpen(true)} tabIndex={-1} aria-hidden
        className={cn("relative mb-[11px] flex h-[46px] w-[90px] flex-col items-center justify-center rounded-[11px] bg-[#20293A] text-white shadow-[0_4px_12px_rgba(15,23,42,0.18)] transition-all duration-300",
          intro ? "pointer-events-auto opacity-100" : "translate-y-1 opacity-0 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100")}>
        <span className="text-[14px] font-bold leading-[16px] tracking-[0.04em]">ZENO</span>
        <span className="text-[12px] font-normal leading-[15px]">Quick Help</span>
        <span className="absolute -bottom-[7px] left-1/2 h-0 w-0 -translate-x-1/2 border-x-[7.5px] border-t-[8px] border-x-transparent border-t-[#20293A]" />
      </button>
      <button onClick={() => setOpen(true)} aria-label="Open ZENO Quick Help, your school assistant"
        className="pointer-events-auto rounded-full transition-transform duration-200 hover:scale-[1.05] active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#3B5BFF]">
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
  const input = React.useRef<HTMLTextAreaElement>(null);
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
  React.useEffect(() => { const el = input.current; if (el) { el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 120)}px`; } }, [text, view]);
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
      if (att || ZENO_OWN.test(q) || GREET.test(q) || (ATTENDANCE_Q.test(q) && !/^\s*mark\b/i.test(q))) return await askZeno(q, att, tempId, corrected ? question : undefined, corrected);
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
  const firstName = String(user?.name || "").split(" ")[0];
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  return (
    <aside aria-label="ZENO — Intelligent School Assistant"
      className="fixed inset-y-0 right-0 z-[60] flex w-full flex-col border-l border-[#DDE2F2] bg-[#F6F7FB] shadow-[-12px_0_36px_rgba(30,42,120,0.12)] print:hidden sm:w-[420px]">
      {/* header */}
      {view === "chat" ? (
        <header className={cn("flex items-center gap-3 px-4 py-3 text-white", GRAD)}>
          <span className="rounded-full p-[2px] ring-2 ring-white/25"><ZenoAvatar size={44} glow={false} /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[17px] font-bold leading-tight tracking-[0.04em]">ZENO</div>
            <div className="flex items-center gap-1.5 whitespace-nowrap text-[12px] leading-snug text-white/80">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#79E05E]" aria-hidden />
              <span className="truncate"><span className="hidden min-[400px]:inline">Intelligent </span>School Assistant</span>
            </div>
          </div>
          <div className="flex items-center">
            <HeadBtn label="New chat" onClick={newChat}><SquarePen className="h-[18px] w-[18px]" /></HeadBtn>
            <HeadBtn label="Your chats" onClick={() => setView("history")}><History className="h-[18px] w-[18px]" /></HeadBtn>
            <HeadBtn label="Usage" onClick={() => setView("usage")}><BarChart3 className="h-[18px] w-[18px]" /></HeadBtn>
            <HeadBtn label="Close" onClick={() => setOpen(false)}><X className="h-[18px] w-[18px]" /></HeadBtn>
          </div>
        </header>
      ) : (
        <header className={cn("flex items-center gap-2 px-3 py-3 text-white", GRAD)}>
          <HeadBtn label="Back to chat" onClick={() => setView("chat")}><ArrowLeft className="h-[18px] w-[18px]" /></HeadBtn>
          <div className="min-w-0 flex-1">
            <div className="text-[16px] font-bold leading-tight">{view === "history" ? "Your chats" : "ZENO usage"}</div>
            <div className="truncate text-[12px] text-white/80">{view === "history" ? "Private to you" : meta?.leadership ? "Whole school · this month" : "Your usage · this month"}</div>
          </div>
          {view === "history" && <button onClick={newChat} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/15 px-3 text-[12.5px] font-semibold text-white transition-colors hover:bg-white/25"><Plus className="h-3.5 w-3.5" />New chat</button>}
          <HeadBtn label="Close" onClick={() => setOpen(false)}><X className="h-[18px] w-[18px]" /></HeadBtn>
        </header>
      )}

      {view === "history" && <HistoryView current={chatId} onOpen={openChat} onDeleted={(id) => { if (id === chatId) { setChatId(null); setMsgs([]); } }} />}
      {view === "usage" && <UsageView />}

      {view === "chat" && (
        <>
          <div ref={scroller} className="flex-1 overflow-y-auto px-4 py-4">
            {!msgs.length && !busy ? (
              <Welcome greet={firstName ? `${greet}, ${firstName}` : greet} suggestions={meta?.suggestions || []} onAsk={ask} onOpen={openChat} onAll={() => setView("history")} />
            ) : (
              <div className="space-y-4">
                {msgs.map((m) => m.role === "user"
                  ? <UserBubble key={m.id} m={m} />
                  : <BotRow key={m.id}>{m.cc ? <CcCard r={m.cc} live={isLive(m.cc)} busy={busy} onSay={ask} onOpen={openTarget} onFile={ccFile}
                    onApprove={() => ccAct(m, "approve")} onCancel={() => ccAct(m, "cancel")} onUndo={() => ccAct(m, "undo")} />
                    : <AnswerBubble m={m} onGo={go} onAsk={ask} onAct={act} />}</BotRow>)}
                {busy && (
                  <BotRow answer={false}>
                    <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-md border border-[#E3E7F3] bg-white px-3.5 py-2.5 shadow-[0_1px_3px_rgba(15,23,42,0.05)]" aria-label="ZENO is thinking">
                      <span className="flex gap-1">{[0, 1, 2].map((k) => <span key={k} className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#5B6CF0]" style={{ animationDelay: `${k * 140}ms` }} />)}</span>
                      <span className="text-[12.5px] text-[#64748B]">{step || "Thinking…"}</span>
                    </div>
                  </BotRow>
                )}
              </div>
            )}
          </div>

          {/* composer */}
          <div className="border-t border-[#E1E5F2] bg-white px-3 pb-2.5 pt-2.5">
            {note && <div role="status" className="mb-2 rounded-lg bg-amber-50 px-3 py-1.5 text-[12px] font-medium text-amber-800">{note}</div>}
            <form onSubmit={(e) => { e.preventDefault(); ask(); }}
              className="rounded-2xl border border-[#D3D9EC] bg-white transition-shadow focus-within:border-[#5468EC] focus-within:ring-[3px] focus-within:ring-[#5468EC]/12">
              {file && (
                <div className="px-3 pt-2.5">
                  <span className="inline-flex max-w-full items-center gap-2 rounded-lg bg-[#F1F4FB] px-2.5 py-1 text-[12px] text-[#334155]">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-[#4F46E5]" /><span className="truncate">{file.name}</span>
                    <button type="button" aria-label="Remove file" onClick={() => setFile(null)} className="rounded p-0.5 hover:bg-white"><X className="h-3 w-3" /></button>
                  </span>
                </div>
              )}
              <textarea ref={input} value={text} rows={1} onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !(e.nativeEvent as any).isComposing) { e.preventDefault(); ask(); } }}
                placeholder={speech.listening ? "Listening…" : "Ask ZENO about your school…"} aria-label="Ask ZENO"
                className="block max-h-[120px] min-h-[44px] w-full resize-none bg-transparent px-3.5 pb-1 pt-3 text-[14px] leading-[1.45] text-[#0B1020] outline-none placeholder:text-[#94A3B8]" />
              <div className="flex items-center gap-1 px-2 pb-2">
                <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,.md,.json,text/*" className="hidden" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
                <IconBtn label="Attach a file" onClick={() => fileRef.current?.click()}><Paperclip className="h-[17px] w-[17px]" /></IconBtn>
                <IconBtn label={speech.listening ? "Stop listening" : "Speak"} active={speech.listening}
                  onClick={() => { if (!speech.toggle()) setNote("Voice input isn't available in this browser — try Chrome or Edge."); }}>
                  <Mic className="h-[17px] w-[17px]" />
                </IconBtn>
                <span className="flex-1" />
                <button type="submit" aria-label="Send" disabled={busy || (!text.trim() && !file)}
                  className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white transition-all", BUBBLE, (busy || (!text.trim() && !file)) ? "opacity-40" : "shadow-[0_4px_12px_rgba(79,70,229,0.35)] hover:scale-105")}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 -translate-x-px translate-y-px" />}
                </button>
              </div>
            </form>
            <p className="mt-1.5 flex items-center justify-center gap-1 text-[11px] text-[#94A3B8]"><ShieldCheck className="h-3 w-3" />Reads your school&apos;s records · changes only after you confirm</p>
          </div>
        </>
      )}
    </aside>
  );
}

/** The empty chat: a greeting, ready-made questions and the last few chats. */
const SUG_ICON: [RegExp, React.ComponentType<{ className?: string }>][] = [
  [/attention/i, Sparkles], [/present|absent|attendance/i, ClipboardCheck], [/leave/i, CalendarClock], [/fee|collect/i, Wallet],
  [/timetable/i, CalendarDays], [/notice|draft/i, Megaphone], [/event|holiday/i, CalendarDays], [/admission/i, GraduationCap],
];
const iconFor = (s: string) => (SUG_ICON.find(([rx]) => rx.test(s)) || [null, MessageSquare])[1];
function Welcome({ greet, suggestions, onAsk, onOpen, onAll }: { greet: string; suggestions: string[]; onAsk: (q: string) => void; onOpen: (id: number) => void; onAll: () => void }) {
  const [recent, setRecent] = React.useState<Chat[]>([]);
  React.useEffect(() => { api<any>("/api/zeno/chats").then((r) => setRecent((r.chats || []).slice(0, 3))).catch(() => {}); }, []);
  return (
    <div className="flex flex-col px-1 pt-4">
      <div className="flex flex-col items-center text-center">
        <ZenoAvatar size={64} />
        <h2 className="mt-3 text-[19px] font-bold tracking-[-0.01em] text-[#0B1020]">{greet}</h2>
        <p className="mt-1 max-w-[320px] text-[13px] leading-relaxed text-[#64748B]">Ask about attendance, fees, leave, timetables and more — or have me draft a notice.</p>
      </div>
      {!!suggestions.length && (
        <section className="mt-5">
          <h3 className="mb-2 px-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-[#94A3B8]">Try asking</h3>
          <div className="grid grid-cols-2 gap-2">
            {suggestions.map((s) => {
              const I = iconFor(s);
              return (
                <button key={s} onClick={() => onAsk(s)}
                  className="group flex min-h-[72px] flex-col items-start gap-2 rounded-xl border border-[#E3E7F3] bg-white p-3 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-px hover:border-[#A9B6F5] hover:shadow-[0_4px_12px_rgba(35,67,201,0.08)]">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EEF2FF] text-[#3346B8] transition-colors group-hover:bg-[#2343C9] group-hover:text-white"><I className="h-4 w-4" /></span>
                  <span className="text-[12.5px] font-medium leading-snug text-[#1E2A4A]">{nb(s)}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}
      {!!recent.length && (
        <section className="mt-5">
          <div className="mb-2 flex items-center justify-between px-0.5">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#94A3B8]">Recent chats</h3>
            <button onClick={onAll} className="text-[12px] font-semibold text-[#2343C9] hover:underline">See all</button>
          </div>
          <ul className="overflow-hidden rounded-xl border border-[#E3E7F3] bg-white">
            {recent.map((c) => (
              <li key={c.id} className="border-b border-[#EEF1F7] last:border-0">
                <button onClick={() => onOpen(c.id)} className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-[#F8F9FE]">
                  <MessageSquare className="h-4 w-4 shrink-0 text-[#94A3B8]" />
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[#1E293B]">{c.title}</span>
                  <span className="shrink-0 text-[11.5px] text-[#94A3B8]">{ago(c.updated_at)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function HeadBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return <button title={label} aria-label={label} onClick={onClick} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/90 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/70">{children}</button>;
}
function IconBtn({ label, onClick, children, active }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean }) {
  return <button type="button" title={label} aria-label={label} onClick={onClick}
    className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors", active ? "animate-pulse bg-rose-50 text-rose-600" : "text-[#64748B] hover:bg-[#EEF1FA] hover:text-[#2343C9]")}>{children}</button>;
}

/** An assistant turn: ZENO's small avatar beside the answer. */
function BotRow({ children, answer = true }: { children: React.ReactNode; answer?: boolean }) {
  return (
    <div className="flex items-start gap-2" data-zeno-answer={answer ? "" : undefined}>
      <span className="mt-0.5 shrink-0"><ZenoAvatar size={26} dot={false} glow={false} /></span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
const nb = (s: string) => String(s || "").replace(/(\d)-([A-Za-z])\b/g, "$1\u2011$2");
const cap = (s: string) => nb(String(s || "").replace(/^\s*\w/, (c) => c.toUpperCase()));
const plainText = (s: string) => fmtMoney(String(s || "")).replace(/\*\*/g, "").replace(/^###?\s*/gm, "").replace(/^\*(.+)\*$/gm, "$1");

function UserBubble({ m }: { m: Msg }) {
  return (
    <div className="flex flex-col items-end gap-1 pl-10">
      {m.attachment && <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#D7DDF0] bg-white px-2 py-1 text-[11.5px] text-[#475569]"><FileText className="h-3 w-3 text-[#4F46E5]" />{m.attachment.name}</span>}
      {!/^\(attached /.test(m.content) && <div className={cn("max-w-full whitespace-pre-wrap break-words rounded-2xl rounded-br-md px-3.5 py-2 text-[13.5px] leading-snug text-white shadow-[0_2px_8px_rgba(79,70,229,0.22)]", BUBBLE)}>{m.content}</div>}
    </div>
  );
}

/** Links to the right screen, then follow-up questions. */
function NextSteps({ links, followups, onGo, onAsk, busy }: { links?: { label: string; nav: any }[]; followups?: string[]; onGo?: (n: any) => void; onAsk: (q: string) => void; busy?: boolean }) {
  if (!links?.length && !followups?.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {(links || []).map((l) => (
        <button key={l.label} onClick={() => onGo?.(l.nav)} className="inline-flex items-center gap-1 rounded-full bg-[#EEF2FF] px-2.5 py-1 text-[12px] font-semibold text-[#2343C9] transition-colors hover:bg-[#E0E7FF]">{l.label}<ArrowRight className="h-3 w-3" /></button>
      ))}
      {(followups || []).map((f) => (
        <button key={f} disabled={busy} onClick={() => onAsk(f)} className="rounded-full border border-[#DDE2F0] bg-white px-2.5 py-1 text-left text-[12px] font-medium text-[#334155] transition-colors hover:border-[#A9B6F5] hover:text-[#2343C9] disabled:opacity-60">{cap(f)}</button>
      ))}
    </div>
  );
}
function CopyBtn({ text }: { text: string }) {
  const [done, setDone] = React.useState(false);
  return (
    <button title="Copy answer" aria-label="Copy answer" onClick={() => { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1400); }}
      className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-[#94A3B8] transition-colors hover:bg-[#F1F4FB] hover:text-[#334155]">
      {done ? <><Check className="h-3 w-3" />Copied</> : <Copy className="h-3 w-3" />}
    </button>
  );
}

function AnswerBubble({ m, onGo, onAsk, onAct }: { m: Msg; onGo: (n: any) => void; onAsk: (q: string) => void; onAct: (m: Msg, a: Act, x: any) => Promise<void> }) {
  const [copied, setCopied] = React.useState(false);
  const pending = (m.actions || []).filter((a) => a.status === "proposed");
  const settled = (m.actions || []).filter((a) => a.status !== "proposed" && a.status !== "superseded");
  const draft = m.draft && !(m.actions || []).some((a) => a.kind === "notice_publish" && a.status === "proposed") ? m.draft : null;
  return (
    <div>
      <div className="rounded-2xl rounded-tl-md border border-[#E3E7F3] bg-white px-3.5 py-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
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
        {settled.length > 0 && (
          <div className="mt-2.5 space-y-1">
            {settled.map((a) => (
              <div key={a.id} className={cn("flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium", a.status === "done" ? "bg-emerald-50 text-emerald-800" : "bg-slate-50 text-slate-500")}>
                {a.status === "done" ? <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <X className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                <span>{a.status === "done" ? "Done" : a.status === "stale" ? "Already decided" : "Cancelled"} — {a.summary}</span>
              </div>
            ))}
          </div>
        )}
        <div className="mt-2.5 flex items-center gap-2 border-t border-[#F1F3F9] pt-2">
          {!!m.checked?.length && <span className="inline-flex min-w-0 items-center gap-1 truncate text-[11px] text-[#94A3B8]"><Database className="h-3 w-3 shrink-0" />Checked: {m.checked.join(" · ")}</span>}
          <span className="flex-1" />
          <CopyBtn text={plainText(m.content)} />
        </div>
      </div>
      <NextSteps links={m.links} followups={m.followups} onGo={onGo} onAsk={onAsk} />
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
const ATTENDANCE_Q = /\b(present|absent(ees)?|attendance)\b/i;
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
  const read = [
    ...(u.chips || []).map(([a, b]: [string, string]) => `${a} ${b}`),
    ...(u.corrections || []).map(([a, b]: [string, string]) => `read “${a}” as ${b}`),
    ...(u.hinglish ? ["understood Hinglish"] : []), ...(u.followOn ? ["same question as before"] : []),
  ];
  const docs = docsOf(r);
  const rows: any[] = r.table?.rows || [];
  const shown = all ? rows : rows.slice(0, 8);
  const cols: string[] = (r.table?.columns || []).filter((c: string, _: number, arr: string[]) => arr.length <= 3 || rows.length < 3 || new Set(rows.map((x) => String(x[c] ?? ""))).size > 1);
  const chartMax = Math.max(...(r.chart?.values || [0]), 1);
  const decided = r.status === "closed";
  const tiles: any[] = r.tiles || [];
  const Btn = ({ children, onClick, tone, disabled }: { children: React.ReactNode; onClick: () => void; tone?: "p" | "o"; disabled?: boolean }) => (
    <button disabled={disabled} onClick={onClick}
      className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold transition-colors disabled:opacity-50",
        tone === "p" ? "bg-[#2343C9] text-white hover:bg-[#1C37A8]" : tone === "o" ? "bg-[#EEF2FF] text-[#2343C9] hover:bg-[#E0E7FF]" : "border border-[#D3D9EC] bg-white text-[#334155] hover:border-[#A9B6F5] hover:text-[#2343C9]")}>{children}</button>
  );
  const copy = [r.title, r.headline, r.question, r.summary, ...(r.insights || [])].filter(Boolean).join("\n");
  return (
    <div>
      <div className="rounded-2xl rounded-tl-md border border-[#E3E7F3] bg-white px-3.5 py-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)]" data-cc-kind={r.kind}>
        {(r.kind !== "answer" || r.workflow) && (
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            <span className={cn("rounded-md px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.05em]", kindCls)}>{kind}{r.workflow ? " · workflow" : ""}</span>
          </div>
        )}
        {r.corrected && <p className="mb-1.5 text-[12.5px] font-medium text-[#475569]">Sorry about that — here is what you asked for.</p>}
        {r.title && <h3 className={cn("font-semibold", r.headline ? "text-[12.5px] text-[#64748B]" : "text-[14px] text-[#0B1020]")}>{r.title}</h3>}
        {r.headline && <div className="mt-0.5 text-[22px] font-bold leading-tight tracking-[-0.01em] tabular-nums text-[#0B1020]">{r.headline}</div>}
        {r.question && <p className="mt-1.5 text-[13.5px] font-semibold text-[#1E293B]">{r.question}</p>}
        {r.summary && <p className="mt-1.5 whitespace-pre-line text-[13.5px] leading-[1.55] text-[#334155]">{r.summary}</p>}
        {!!r.fields?.length && (
          <div className="mt-2.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg bg-[#F8F9FE] p-2.5 text-[12.5px]">
            {r.fields.map(([a, b]: [string, any], i: number) => <React.Fragment key={i}><span className="text-[#64748B]">{a}</span><b className="min-w-0 break-words font-semibold text-[#0B1020]">{String(b ?? "")}</b></React.Fragment>)}
          </div>
        )}
        {!!tiles.length && (
          <div className={cn("mt-2.5 grid gap-2", tiles.length % 3 === 0 ? "grid-cols-3" : "grid-cols-2")}>
            {tiles.map((t: any, i: number) => (
              <div key={i} className={cn("min-w-0 rounded-xl border px-2.5 py-2", t.tone === "bad" || t.tone === "red" ? "border-rose-100 bg-rose-50/60" : t.tone === "good" || t.tone === "green" ? "border-emerald-100 bg-emerald-50/60" : "border-[#EEF1F7] bg-[#F8F9FE]")}>
                <div className="truncate text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">{t.label}</div>
                <div className="mt-0.5 truncate text-[15px] font-bold tabular-nums text-[#0B1020]">{String(t.value)}</div>
                {t.sub && <div className="truncate text-[11px] text-[#64748B]">{t.sub}</div>}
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
            <div className="max-h-[340px] overflow-auto rounded-lg border border-[#EEF1F7]">
              <table className="w-full border-collapse text-[12px]">
                <thead className="sticky top-0 bg-[#F8F9FE]"><tr>{cols.map((c: string) => <th key={c} className="whitespace-nowrap border-b border-[#E3E7F3] px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-[0.03em] text-[#64748B]">{colLabel(c)}</th>)}</tr></thead>
                <tbody>{shown.map((row: any, i: number) => <tr key={i} className="hover:bg-[#F8F9FE]">{cols.map((c: string) => <td key={c} className="whitespace-nowrap border-b border-[#F1F3F9] px-2 py-1.5 align-top text-[#1E293B]">{String(row[c] ?? "")}</td>)}</tr>)}</tbody>
              </table>
            </div>
            {rows.length > 8 && <button onClick={() => setAll(!all)} className="mt-1.5 inline-flex items-center gap-1 text-[12px] font-semibold text-[#2343C9]"><ChevronDown className={cn("h-3.5 w-3.5 transition-transform", all && "rotate-180")} />{all ? "Show fewer" : `Show all ${rows.length} rows`}</button>}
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
            {(allOpts || r.options.length <= 14 ? r.options : r.options.slice(0, 12)).map((o: any, i: number) => <button key={i} disabled={busy} onClick={() => onSay(String(r.kind === "suggest" ? o.value : o.label))} className="rounded-full border border-[#DDE2F0] bg-white px-2.5 py-1 text-[12px] font-medium text-[#334155] transition-colors hover:border-[#A9B6F5] hover:text-[#2343C9]">{o.label}</button>)}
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
            {r.open && <Btn tone="o" onClick={() => onOpen(r.open)}>{r.open.module ? `Open ${r.open.label || "screen"}` : r.open.view === "sheet" ? "Open score sheet" : "Open Examinations workspace"}<ArrowRight className="h-3.5 w-3.5" /></Btn>}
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
        <div className="mt-2.5 flex items-center gap-2 border-t border-[#F1F3F9] pt-2">
          {(read.length > 0 || r.trace?.length) ? (
            <details className="group min-w-0 flex-1 text-[11px] text-[#94A3B8]">
              <summary className="inline-flex cursor-pointer list-none items-center gap-1 hover:text-[#475569]"><Sparkles className="h-3 w-3" />{r.agent ? "AI agent · " : ""}How I read this<ChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" /></summary>
              {read.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1">{read.map((x, i) => <span key={i} className="rounded-md bg-[#F1F4FB] px-1.5 py-0.5 text-[#475569]">{x}</span>)}</div>}
              {!!r.trace?.length && <ol className="mt-1.5 list-decimal space-y-0.5 pl-4 text-[#475569]">{r.trace.map((t: any, i: number) => <li key={i}><code className="text-[10.5px]">{t.tool}</code> {t.summary}</li>)}</ol>}
            </details>
          ) : <span className="inline-flex flex-1 items-center gap-1 text-[11px] text-[#94A3B8]"><Database className="h-3 w-3" />From the school&apos;s records</span>}
          <CopyBtn text={copy} />
        </div>
      </div>
      {!!r.next?.length && <NextSteps followups={r.next} onAsk={onSay} busy={busy} />}
    </div>
  );
}

/** Confirm cards. Leave requests: one row per person with Approve / Reject; a notice: edit, then publish. */
function ActionCards({ m, actions, onAct }: { m: Msg; actions: Act[]; onAct: (m: Msg, a: Act, x: any) => Promise<void> }) {
  const [picked, setPicked] = React.useState<Act | null>(actions.length === 1 ? actions[0] : null);
  const sel = picked ? actions.find((a) => a.id === picked.id) || null : null;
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
  const confirm = sel && (
    <div className="rounded-xl border border-[#D7DDF0] bg-[#F8F9FE] p-3">
      <div className="text-[12.5px] font-semibold text-[#0B1020]">{sel.summary}?</div>
      {sel.kind === "notice_publish" && (
        <div className="mt-2 space-y-2">
          <input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Notice title" className="h-9 w-full rounded-lg border border-[#D3D9EC] bg-white px-3 text-[13px] font-semibold outline-none focus:border-[#5468EC] focus:ring-2 focus:ring-[#5468EC]/12" />
          <textarea value={body} onChange={(e) => setBody(e.target.value)} aria-label="Notice text" rows={8} className="w-full resize-y rounded-lg border border-[#D3D9EC] bg-white px-3 py-2 text-[12.5px] leading-relaxed outline-none focus:border-[#5468EC] focus:ring-2 focus:ring-[#5468EC]/12" />
        </div>
      )}
      {sel.needsNote && <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (shared with the staff member)" aria-label="Reason" className="mt-2 h-9 w-full rounded-lg border border-[#D3D9EC] bg-white px-3 text-[12.5px] outline-none focus:border-[#5468EC] focus:ring-2 focus:ring-[#5468EC]/12" />}
      {err && <div className="mt-2 text-[12px] font-medium text-rose-600">{err}</div>}
      <div className="mt-2.5 flex items-center gap-2">
        <button disabled={busy} onClick={() => run(sel.kind === "notice_publish" ? { edit: { title, body } } : { note: reason })}
          className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold text-white disabled:opacity-60", sel.tone === "bad" ? "bg-rose-600 hover:bg-rose-700" : "bg-[#2343C9] hover:bg-[#1C37A8]")}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}{sel.kind === "notice_publish" ? "Publish" : sel.tone === "bad" ? "Confirm rejection" : "Confirm approval"}
        </button>
        <button disabled={busy} onClick={() => (actions.length > 1 ? setPicked(null) : run({ cancel: true }))} className="h-8 rounded-lg border border-[#D3D9EC] bg-white px-3 text-[12.5px] font-semibold text-[#334155] hover:bg-slate-50">Cancel</button>
      </div>
    </div>
  );
  // leave requests, grouped one row per request
  if (actions.every((a) => a.kind === "leave_decide") && actions.length > 1) {
    const groups: { key: string; person: string; detail?: string; acts: Act[] }[] = [];
    for (const a of actions) {
      const key = String(a.args?.id ?? a.id);
      let g = groups.find((x) => x.key === key);
      if (!g) { g = { key, person: a.person || a.label.replace(/^(Approve|Reject)\s+/, ""), detail: a.detail, acts: [] }; groups.push(g); }
      g.acts.push(a);
    }
    return (
      <div className="mt-3 overflow-hidden rounded-xl border border-[#E3E7F3]">
        {groups.map((g) => (
          <div key={g.key} className="border-b border-[#EEF1F7] px-3 py-2.5 last:border-0">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold text-[#0B1020]">{g.person}</div>
                {g.detail && <div className="text-[11.5px] leading-snug text-[#64748B]">{g.detail}</div>}
              </div>
              {g.acts.map((a) => (
                <button key={a.id} onClick={() => setPicked(sel?.id === a.id ? null : a)} aria-pressed={sel?.id === a.id} title={a.summary}
                  className={cn("inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2 text-[11.5px] font-semibold transition-colors",
                    sel?.id === a.id ? (a.tone === "bad" ? "border-rose-600 bg-rose-600 text-white" : "border-emerald-600 bg-emerald-600 text-white")
                      : a.tone === "bad" ? "border-rose-200 bg-white text-rose-700 hover:bg-rose-50" : "border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50")}>
                  {a.tone === "bad" ? <X className="h-3 w-3" /> : <Check className="h-3 w-3" />}{a.tone === "bad" ? "Reject" : "Approve"}
                </button>
              ))}
            </div>
            {sel && g.acts.some((a) => a.id === sel.id) && <div className="mt-2">{confirm}</div>}
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="mt-3 space-y-2">
      {actions.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {actions.map((a) => (
            <button key={a.id} onClick={() => setPicked(a)} aria-pressed={sel?.id === a.id}
              className={cn("rounded-lg border px-2.5 py-1 text-[12px] font-semibold transition-colors",
                sel?.id === a.id ? "border-[#2343C9] bg-[#2343C9] text-white" : a.tone === "bad" ? "border-rose-200 bg-white text-rose-700 hover:bg-rose-50" : "border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50")}>{a.label}</button>
          ))}
        </div>
      )}
      {confirm}
    </div>
  );
}

/* ---------------------------------------------------------------- your chats */
const when = (s: string) => { const d = new Date(String(s).replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(s)) ? "" : "Z")); return isNaN(+d) ? null : d; };
const dmy = (s: string) => { const d = when(s); return d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : s; };
function ago(s: string) {
  const d = when(s); if (!d) return "";
  const mins = Math.round((Date.now() - +d) / 60000);
  if (mins < 1) return "now"; if (mins < 60) return `${mins}m ago`;
  const h = Math.round(mins / 60); if (h < 24) return `${h}h ago`;
  const days = Math.round(h / 24); if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
function bucket(s: string) {
  const d = when(s); if (!d) return "Earlier";
  const start = new Date(); start.setHours(0, 0, 0, 0);
  if (+d >= +start) return "Today";
  if (+d >= +start - 86400000) return "Yesterday";
  if (+d >= +start - 6 * 86400000) return "This week";
  return "Earlier";
}
function HistoryView({ current, onOpen, onDeleted }: { current: number | null; onOpen: (id: number) => void; onDeleted: (id: number) => void }) {
  const [chats, setChats] = React.useState<Chat[] | null>(null);
  const [del, setDel] = React.useState<Chat | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [q, setQ] = React.useState("");
  const load = React.useCallback(() => api<any>("/api/zeno/chats").then((r) => setChats(r.chats)).catch((e) => setErr(e.message)), []);
  React.useEffect(() => { load(); }, [load]);
  const remove = async () => {
    if (!del) return;
    try { await api(`/api/zeno/chats/${del.id}`, { method: "DELETE" }); onDeleted(del.id); setChats((c) => (c || []).filter((x) => x.id !== del.id)); } catch (e: any) { setErr(e.message); }
    setDel(null);
  };
  const list = (chats || []).filter((c) => !q.trim() || c.title.toLowerCase().includes(q.trim().toLowerCase()));
  const groups = ["Today", "Yesterday", "This week", "Earlier"].map((g) => ({ g, items: list.filter((c) => bucket(c.updated_at) === g) })).filter((x) => x.items.length);
  return (
    <div className="flex-1 overflow-y-auto px-4 py-4">
      {err && <div className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-[12.5px] text-rose-700">{err}</div>}
      {!!chats?.length && (
        <label className="mb-3 flex h-10 items-center gap-2 rounded-xl border border-[#DDE2F0] bg-white px-3 focus-within:border-[#5468EC] focus-within:ring-[3px] focus-within:ring-[#5468EC]/12">
          <Search className="h-4 w-4 text-[#94A3B8]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your chats" aria-label="Search your chats" className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-[#94A3B8]" />
          {q && <button aria-label="Clear search" onClick={() => setQ("")} className="text-[#94A3B8] hover:text-[#334155]"><X className="h-3.5 w-3.5" /></button>}
        </label>
      )}
      {!chats ? <div className="space-y-2">{[0, 1, 2].map((k) => <div key={k} className="h-[54px] animate-pulse rounded-xl bg-white" />)}</div>
        : !chats.length ? (
          <div className="flex flex-col items-center pt-14 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEF2FF] text-[#3346B8]"><MessageSquare className="h-6 w-6" /></span>
            <p className="mt-3 text-[14px] font-semibold text-[#0B1020]">No chats yet</p>
            <p className="mt-1 text-[12.5px] text-[#64748B]">Ask ZENO something and it will appear here.</p>
          </div>
        ) : !list.length ? <p className="pt-8 text-center text-[13px] text-[#64748B]">No chats match “{q}”.</p>
          : groups.map(({ g, items }) => (
            <section key={g} className="mb-4">
              <h3 className="mb-1.5 px-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-[#94A3B8]">{g}</h3>
              <ul className="overflow-hidden rounded-xl border border-[#E3E7F3] bg-white">
                {items.map((c) => (
                  <li key={c.id} className={cn("group flex items-center border-b border-[#EEF1F7] last:border-0", c.id === current && "bg-[#F5F7FF]")}>
                    <button onClick={() => onOpen(c.id)} className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2.5 text-left">
                      <MessageSquare className={cn("h-4 w-4 shrink-0", c.id === current ? "text-[#2343C9]" : "text-[#94A3B8]")} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-[#0B1020]">{c.title}</span>
                        <span className="block text-[11.5px] text-[#94A3B8]">{ago(c.updated_at)} · {c.messages} message{c.messages === 1 ? "" : "s"}{c.id === current ? " · open now" : ""}</span>
                      </span>
                    </button>
                    <button aria-label={`Delete “${c.title}”`} title="Delete chat" onClick={() => setDel(c)} className="mr-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#94A3B8] transition-colors hover:bg-rose-50 hover:text-rose-600 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"><Trash2 className="h-4 w-4" /></button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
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
  if (!u) return <div className="space-y-3 p-4">{[0, 1, 2].map((k) => <div key={k} className="h-20 animate-pulse rounded-xl bg-white" />)}</div>;
  const p = u.allowance ? Math.min(100, (u.tokens / u.allowance) * 100) : 0;
  const n = (x: number) => Number(x || 0).toLocaleString("en-IN");
  const monthName = (m: string) => { const [y, mo] = String(m || "").split("-").map(Number); return y && mo ? new Date(y, mo - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : m; };
  const Card = ({ title, rows }: { title: string; rows: { k: React.ReactNode; v: number }[] }) => {
    const max = Math.max(1, ...rows.map((r) => r.v));
    return (
      <section className="mt-3 rounded-xl border border-[#E3E7F3] bg-white p-3.5">
        <h3 className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#94A3B8]">{title}</h3>
        {rows.length ? (
          <ul className="mt-2 space-y-2.5">{rows.map((r, i) => (
            <li key={i}>
              <div className="flex items-center justify-between gap-3 text-[13px] text-[#334155]"><span className="min-w-0 truncate">{r.k}</span><span className="font-semibold tabular-nums text-[#0B1020]">{n(r.v)}</span></div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#EEF1F7]"><div className={cn("h-full rounded-full", BUBBLE)} style={{ width: `${Math.max(2, (r.v * 100) / max)}%` }} /></div>
            </li>
          ))}</ul>
        ) : <p className="mt-1.5 text-[12.5px] text-[#94A3B8]">Nothing yet.</p>}
      </section>
    );
  };
  return (
    <div className="flex-1 overflow-y-auto px-4 py-4">
      <section className="rounded-xl border border-[#E3E7F3] bg-white p-3.5">
        <div className="flex items-baseline justify-between">
          <h3 className="text-[13px] font-semibold text-[#0B1020]">{monthName(u.month)}</h3>
          <span className={cn("text-[12px] font-semibold", p > 90 ? "text-rose-600" : "text-[#64748B]")}>{p < 1 && u.tokens ? "<1" : Math.round(p)}% used</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#EEF1F7]"><div className={cn("h-full rounded-full", p > 90 ? "bg-rose-500" : BUBBLE)} style={{ width: `${Math.max(p, u.tokens ? 1.5 : 0)}%` }} /></div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {[["Questions", n(u.questions)], ["Tokens used", n(u.tokens)], ["Allowance", n(u.allowance)]].map(([k, v]) => (
            <div key={k} className="min-w-0 rounded-lg bg-[#F8F9FE] px-2.5 py-2">
              <div className="truncate text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">{k}</div>
              <div className="mt-0.5 truncate text-[14px] font-bold tabular-nums text-[#0B1020]">{v}</div>
            </div>
          ))}
        </div>
        <p className="mt-2.5 text-[12px] leading-relaxed text-[#64748B]">{u.scope === "school"
          ? `Staff other than leadership can use up to ${u.staff_share_pct}% of the school's allowance each.`
          : `You can use up to ${u.staff_share_pct}% of the school's monthly allowance (${n(u.school_allowance)} tokens).`}</p>
      </section>
      {u.scope === "school" && <Card title="By person" rows={(u.by_person || []).map((r: any) => ({ k: <>{r.name}{r.role ? <span className="text-[#94A3B8]"> · {String(r.role).toLowerCase()}</span> : null}</>, v: r.tokens }))} />}
      <Card title="By engine" rows={(u.by_model || []).map((r: any) => ({ k: r.model, v: r.tokens }))} />
      <Card title="Recent months" rows={(u.months || []).map((r: any) => ({ k: monthName(r.month), v: r.tokens }))} />
    </div>
  );
}

/** Mounted once in the app shell. */
export function Zeno() {
  return <><ZenoLauncher /><ZenoPanel /></>;
}
