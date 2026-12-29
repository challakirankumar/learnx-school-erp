"use client";
// Lesson slides — the deck built from a lesson plan, shown three ways from the same data:
// a 16:9 slide renderer (thumbnails and the full-screen smart-board presenter) and an
// editable PowerPoint (.pptx) with speaker notes, built in the browser with pptxgenjs.
import * as React from "react";
import { ChevronLeft, ChevronRight, Download, Eye, EyeOff, Maximize2, MessageSquareText, X, Loader2, Grid3x3 } from "lucide-react";
import { cn } from "@/lib/utils";

export type DeckQ = { question: string; options?: string[] | null; answer?: string; type?: string; figure?: string | null; sub?: { text: string; answer: string }[] | null };
export type Slide = {
  n: number; layout: "title" | "bullets" | "question" | "vocab" | "figure" | "example" | "activity" | "questions" | "mistakes" | "homework";
  kicker?: string; title: string; subtitle?: string; meta?: string; school?: string; bullets?: string[]; body?: string; minutes?: number;
  rows?: any[]; steps?: string[]; answer?: string; figure?: { svg: string; caption?: string } | null; questions?: DeckQ[]; notes?: string;
};
export type DeckMeta = { school?: string; grade?: string; subject?: string; plan_title?: string };

export const THEMES: Record<string, { name: string; dark: string; accent: string; soft: string; ink: string }> = {
  navy: { name: "Navy classroom", dark: "#1E2A78", accent: "#F59E0B", soft: "#EEF1FA", ink: "#0B1020" },
  teal: { name: "Teal fresh", dark: "#0F5257", accent: "#F97316", soft: "#E9F5F4", ink: "#0B1F20" },
  plum: { name: "Plum warm", dark: "#4C1D5E", accent: "#10B981", soft: "#F5EEF8", ink: "#1D0B24" },
};
const opt = (i: number) => "ABCDEF"[i];

/* ---------------- one slide, drawn at 1280 × 720 and scaled ---------------- */
export function SlideView({ s, theme = "navy", meta, reveal = true, total }: { s: Slide; theme?: string; meta?: DeckMeta; reveal?: boolean; total?: number }) {
  const T = THEMES[theme] || THEMES.navy;
  if (s.layout === "title") {
    return (
      <div className="relative flex h-full w-full flex-col justify-center overflow-hidden px-[110px]" style={{ background: T.dark, color: "#fff" }}>
        <div className="absolute -right-24 -top-24 h-[420px] w-[420px] rounded-full opacity-20" style={{ background: T.accent }} />
        <div className="absolute -bottom-40 right-40 h-[300px] w-[300px] rounded-full opacity-10" style={{ background: "#fff" }} />
        <div className="text-[26px] font-semibold uppercase tracking-[0.18em]" style={{ color: T.accent }}>{s.meta}</div>
        <div className="mt-5 max-w-[1000px] text-[72px] font-extrabold leading-[1.05]">{s.title}</div>
        {s.subtitle && <div className="mt-6 max-w-[1000px] text-[30px] font-medium opacity-85">{s.subtitle}</div>}
        <div className="absolute bottom-[56px] left-[110px] text-[22px] opacity-70">{s.school || meta?.school}</div>
      </div>
    );
  }
  const len = (x?: string) => (x || "").length;
  const titleSize = len(s.title) > 140 ? 30 : len(s.title) > 90 ? 36 : len(s.title) > 55 ? 44 : 52;
  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-white" style={{ color: T.ink }}>
      <div className="h-[14px] w-full" style={{ background: T.dark }} />
      <div className="flex flex-1 flex-col px-[80px] pb-[70px] pt-[44px]">
        {s.kicker && <div className="mb-3 inline-flex w-fit rounded-full px-4 py-1.5 text-[20px] font-bold uppercase tracking-[0.12em]" style={{ background: T.soft, color: T.dark }}>{s.kicker}</div>}
        <div className="font-extrabold leading-[1.15]" style={{ fontSize: titleSize, color: T.dark }}>{s.title}</div>
        <div className="mt-7 min-h-0 flex-1">{body(s, T, reveal)}</div>
      </div>
      <div className="absolute bottom-0 left-0 right-0 flex items-center justify-between px-[80px] pb-[22px] text-[17px] text-slate-400">
        <span>{[meta?.school, meta?.grade, meta?.subject].filter(Boolean).join(" · ")}</span>
        <span>{s.n}{total ? ` / ${total}` : ""}</span>
      </div>
      <div className="absolute bottom-0 left-0 h-[6px] w-[220px]" style={{ background: T.accent }} />
    </div>
  );
}

function body(s: Slide, T: (typeof THEMES)[string], reveal: boolean) {
  const bulletSize = (list: string[]) => { const n = list.join(" ").length; return n > 600 ? 22 : n > 380 ? 26 : n > 220 ? 30 : 34; };
  switch (s.layout) {
    case "bullets": {
      const b = s.bullets || []; const fs = bulletSize(b);
      return <ul className="space-y-5">{b.map((x, i) => <li key={i} className="flex gap-5" style={{ fontSize: fs, lineHeight: 1.35 }}><span className="mt-[0.45em] h-[14px] w-[14px] shrink-0 rounded-full" style={{ background: T.accent }} />{x}</li>)}</ul>;
    }
    case "question":
      return <div className="flex h-full items-center justify-center"><div className="rounded-[28px] px-16 py-12 text-center text-[40px] font-semibold leading-snug" style={{ background: T.soft, color: T.dark }}>💭 Think — pair — share</div></div>;
    case "vocab":
      return (
        <div className="grid gap-4">
          {(s.rows || []).map((r: any, i: number) => (
            <div key={i} className="flex overflow-hidden rounded-2xl border-2" style={{ borderColor: T.soft }}>
              <div className="flex w-[340px] shrink-0 items-center px-6 py-4 text-[28px] font-bold" style={{ background: T.soft, color: T.dark }}>{r.term}</div>
              <div className="flex items-center px-6 py-4 text-[25px] leading-snug">{r.meaning}</div>
            </div>
          ))}
        </div>
      );
    case "figure":
      return (
        <div className="flex h-full gap-10">
          {!!s.bullets?.length && <ul className="flex-1 space-y-4">{s.bullets.map((x, i) => <li key={i} className="flex gap-4 text-[26px] leading-snug"><span className="mt-[0.45em] h-3 w-3 shrink-0 rounded-full" style={{ background: T.accent }} />{x}</li>)}</ul>}
          {s.figure && <div className="flex flex-1 flex-col items-center justify-center"><div className="flex max-h-[420px] w-full items-center justify-center [&_svg]:h-auto [&_svg]:max-h-[400px] [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: s.figure.svg }} />{s.figure.caption && <div className="mt-2 text-[20px] text-slate-500">{s.figure.caption}</div>}</div>}
        </div>
      );
    case "example":
      return (
        <div className="flex h-full gap-8">
          <div className="flex-1">
            <ol className="space-y-3">{(s.steps || []).map((x, i) => <li key={i} className="flex gap-4 text-[27px] leading-snug"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[20px] font-bold text-white" style={{ background: T.dark }}>{i + 1}</span><span className="pt-0.5">{x}</span></li>)}</ol>
            {reveal && s.answer && <div className="mt-6 inline-block rounded-2xl border-2 border-emerald-300 bg-emerald-50 px-6 py-3 text-[28px] font-bold text-emerald-800">Answer: {s.answer}</div>}
          </div>
          {s.figure?.svg && <div className="w-[38%] [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: s.figure.svg }} />}
        </div>
      );
    case "activity":
      return (
        <div className="flex h-full gap-10">
          <div className="flex-1 text-[27px] leading-snug">{s.body}</div>
          <div className="w-[40%] rounded-3xl p-7" style={{ background: T.soft }}>
            {s.minutes ? <div className="mb-4 inline-block rounded-full px-4 py-1 text-[22px] font-bold text-white" style={{ background: T.accent }}>⏱ {s.minutes} minutes</div> : null}
            <ul className="space-y-3">{(s.bullets || []).map((x, i) => <li key={i} className="text-[23px] leading-snug">✓ {x}</li>)}</ul>
          </div>
        </div>
      );
    case "questions":
    case "homework": {
      const qs = s.questions || [];
      const n = qs.reduce((a, q) => a + q.question.length + (q.options || []).join("").length, 0);
      const fs = n > 700 ? 21 : n > 420 ? 24 : 28;
      return (
        <div className="space-y-5">
          {s.layout === "homework" && s.body && <div className="rounded-2xl px-6 py-4 text-[25px] leading-snug" style={{ background: T.soft }}>{s.body}{s.minutes ? <b> (about {s.minutes} min)</b> : null}</div>}
          {qs.map((q, i) => (
            <div key={i} className="flex gap-5" style={{ fontSize: fs }}>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[22px] font-bold text-white" style={{ background: T.dark }}>{i + 1}</span>
              <div className="min-w-0 flex-1 leading-snug">
                <div className="whitespace-pre-line">{q.question}</div>
                {q.options && <div className="mt-2 grid grid-cols-2 gap-x-8 gap-y-1 opacity-90">{q.options.map((o, j) => <span key={j} className={cn(reveal && o === q.answer && "font-bold text-emerald-700")}>({opt(j)}) {o}</span>)}</div>}
                {reveal && q.answer && !q.options && <div className="mt-1.5 font-semibold text-emerald-700">✓ {q.answer}</div>}
              </div>
            </div>
          ))}
        </div>
      );
    }
    case "mistakes":
      return (
        <div className="space-y-5">
          {(s.rows || []).map((r: any, i: number) => (
            <div key={i} className="grid grid-cols-2 gap-5">
              <div className="rounded-2xl border-2 border-rose-200 bg-rose-50 px-6 py-4 text-[25px] leading-snug text-rose-900"><b>✗ </b>{r.wrong}</div>
              <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50 px-6 py-4 text-[25px] leading-snug text-emerald-900"><b>✓ </b>{reveal ? r.fix : "…"}</div>
            </div>
          ))}
        </div>
      );
  }
  return null;
}

/** A slide scaled to the width of its box. */
export function ScaledSlide({ s, theme, meta, reveal, total, className }: { s: Slide; theme?: string; meta?: DeckMeta; reveal?: boolean; total?: number; className?: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [w, setW] = React.useState(0);
  React.useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); setW(el.clientWidth); return () => ro.disconnect(); }, []);
  const k = w / 1280;
  return (
    <div ref={ref} className={cn("relative w-full overflow-hidden rounded-lg bg-white shadow", className)} style={{ aspectRatio: "16 / 9" }}>
      {w > 0 && <div style={{ width: 1280, height: 720, transform: `scale(${k})`, transformOrigin: "top left" }}><SlideView s={s} theme={theme} meta={meta} reveal={reveal} total={total} /></div>}
    </div>
  );
}

/* ---------------- full-screen presenter for the smart board ---------------- */
export function Presenter({ deck, meta, theme = "navy", start = 0, onClose }: { deck: Slide[]; meta?: DeckMeta; theme?: string; start?: number; onClose: () => void }) {
  const [i, setI] = React.useState(start);
  const [reveal, setReveal] = React.useState(false);
  const [notes, setNotes] = React.useState(false);
  const [grid, setGrid] = React.useState(false);
  const boxRef = React.useRef<HTMLDivElement>(null);
  const go = React.useCallback((d: number) => { setI((x) => Math.max(0, Math.min(deck.length - 1, x + d))); setReveal(false); }, [deck.length]);
  React.useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") { e.preventDefault(); go(1); }
      else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); go(-1); }
      else if (e.key === "Escape") onClose();
      else if (e.key.toLowerCase() === "a") setReveal((r) => !r);
      else if (e.key.toLowerCase() === "n") setNotes((r) => !r);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [go, onClose]);
  const s = deck[i];
  const full = () => { const el = boxRef.current; if (el && !document.fullscreenElement) void el.requestFullscreen?.().catch(() => {}); else void document.exitFullscreen?.(); };
  return (
    <div ref={boxRef} className="fixed inset-0 z-[80] flex flex-col bg-[#0B1020]" role="dialog" aria-label="Slide presenter">
      <div className="flex items-center gap-2 px-4 py-2 text-white/80">
        <span className="text-[13px] font-semibold">{meta?.plan_title || "Lesson slides"}</span>
        <span className="text-[12px] text-white/50">Slide {i + 1} of {deck.length} · ← → to move · A answers · N notes</span>
        <div className="ml-auto flex items-center gap-1">
          <PBtn on={reveal} onClick={() => setReveal((r) => !r)} icon={reveal ? EyeOff : Eye}>{reveal ? "Hide answers" : "Show answers"}</PBtn>
          <PBtn on={notes} onClick={() => setNotes((r) => !r)} icon={MessageSquareText}>Notes</PBtn>
          <PBtn on={grid} onClick={() => setGrid((r) => !r)} icon={Grid3x3}>All slides</PBtn>
          <PBtn onClick={full} icon={Maximize2}>Full screen</PBtn>
          <PBtn onClick={onClose} icon={X}>Close</PBtn>
        </div>
      </div>
      {grid ? (
        <div className="grid flex-1 grid-cols-2 gap-4 overflow-auto p-6 md:grid-cols-4">
          {deck.map((x, k) => <button key={k} onClick={() => { setI(k); setGrid(false); }} className={cn("rounded-lg text-left ring-offset-2 ring-offset-[#0B1020]", k === i && "ring-2 ring-amber-400")}><ScaledSlide s={x} theme={theme} meta={meta} total={deck.length} /></button>)}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 items-center gap-3 px-3 pb-3">
          <button aria-label="Previous slide" onClick={() => go(-1)} disabled={i === 0} className="rounded-full bg-white/10 p-3 text-white hover:bg-white/20 disabled:opacity-30"><ChevronLeft className="h-6 w-6" /></button>
          <div className="flex min-w-0 flex-1 flex-col items-center gap-3">
            <div className="w-full" style={{ maxWidth: `min(100%, calc((100vh - ${notes ? 230 : 110}px) * 16 / 9))` }}>
              <ScaledSlide s={s} theme={theme} meta={meta} reveal={reveal} total={deck.length} className="rounded-xl shadow-2xl" />
            </div>
            {notes && <div className="max-h-[120px] w-full max-w-5xl overflow-auto whitespace-pre-line rounded-xl bg-white/10 px-4 py-3 text-[14px] leading-relaxed text-white/90"><b className="text-amber-300">Teacher notes: </b>{s.notes || "—"}</div>}
          </div>
          <button aria-label="Next slide" onClick={() => go(1)} disabled={i === deck.length - 1} className="rounded-full bg-white/10 p-3 text-white hover:bg-white/20 disabled:opacity-30"><ChevronRight className="h-6 w-6" /></button>
        </div>
      )}
      <div className="h-1 bg-white/10"><div className="h-full bg-amber-400 transition-all" style={{ width: `${((i + 1) / deck.length) * 100}%` }} /></div>
    </div>
  );
}
function PBtn({ on, onClick, icon: Icon, children }: { on?: boolean; onClick: () => void; icon: any; children: React.ReactNode }) {
  return <button onClick={onClick} className={cn("flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold transition-colors", on ? "bg-amber-400 text-[#0B1020]" : "text-white/80 hover:bg-white/10")}><Icon className="h-4 w-4" /><span className="hidden sm:inline">{children}</span></button>;
}

/* ---------------- PowerPoint export ---------------- */
async function svgToPng(svg: string, maxW = 1400): Promise<{ data: string; w: number; h: number } | null> {
  try {
    const m = svg.match(/viewBox="[\d.\-]+\s+[\d.\-]+\s+([\d.]+)\s+([\d.]+)"/);
    const vw = m ? +m[1] : 600, vh = m ? +m[2] : 400;
    const scale = Math.min(3, maxW / vw);
    const fixed = svg.includes("xmlns=") ? svg : svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
    const img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(fixed.replace(/style="max-width:100%;height:auto"/, ""));
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
    const c = document.createElement("canvas");
    c.width = Math.round(vw * scale); c.height = Math.round(vh * scale);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return { data: c.toDataURL("image/png"), w: vw, h: vh };
  } catch { return null; }
}
const fit = (n: number, steps: [number, number][]) => { for (const [lim, size] of steps) if (n <= lim) return size; return steps[steps.length - 1][1]; };

export async function downloadPptx(deck: Slide[], meta: DeckMeta, theme = "navy", fileName = "Lesson slides") {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const T = THEMES[theme] || THEMES.navy;
  const hex = (c: string) => c.replace("#", "");
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE"; // 13.33 × 7.5 in
  pptx.title = meta.plan_title || fileName;
  pptx.company = meta.school || "";
  const W = 13.33, X = 0.7, CW = W - 2 * X;
  const footer = (sl: any, n: number) => {
    sl.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: W, h: 0.14, fill: { color: hex(T.dark) }, line: { color: hex(T.dark) } });
    sl.addShape(pptx.ShapeType.rect, { x: 0, y: 7.44, w: 2.3, h: 0.06, fill: { color: hex(T.accent) }, line: { color: hex(T.accent) } });
    sl.addText([meta.school, meta.grade, meta.subject].filter(Boolean).join(" · "), { x: X, y: 7.0, w: 9, h: 0.35, fontSize: 11, color: "94A3B8", fontFace: "Calibri" });
    sl.addText(`${n} / ${deck.length}`, { x: W - X - 1.5, y: 7.0, w: 1.5, h: 0.35, fontSize: 11, color: "94A3B8", align: "right", fontFace: "Calibri" });
  };
  const head = (sl: any, s: Slide) => {
    let y = 0.45;
    if (s.kicker) { sl.addText(s.kicker.toUpperCase(), { x: X, y, w: Math.min(6, 0.3 + s.kicker.length * 0.16), h: 0.4, fontSize: 13, bold: true, color: hex(T.dark), fill: { color: hex(T.soft) }, align: "center", fontFace: "Calibri", charSpacing: 2 }); y += 0.55; }
    const ts = fit(s.title.length, [[45, 36], [80, 30], [130, 24], [220, 20], [9999, 17]]);
    const th = ts >= 28 ? 0.9 : s.title.length > 130 ? 1.5 : 1.2;
    sl.addText(s.title, { x: X, y, w: CW, h: th, fontSize: ts, bold: true, color: hex(T.dark), fontFace: "Calibri", valign: "top" });
    return y + th + 0.15;
  };
  for (const s of deck) {
    const sl = pptx.addSlide();
    if (s.notes) sl.addNotes(s.notes);
    if (s.layout === "title") {
      sl.background = { color: hex(T.dark) };
      sl.addShape(pptx.ShapeType.ellipse, { x: 10.2, y: -1.4, w: 4.6, h: 4.6, fill: { color: hex(T.accent), transparency: 75 }, line: { color: hex(T.dark), transparency: 100 } });
      sl.addText((s.meta || "").toUpperCase(), { x: 1, y: 1.6, w: 11, h: 0.5, fontSize: 18, bold: true, color: hex(T.accent), fontFace: "Calibri", charSpacing: 3 });
      sl.addText(s.title, { x: 1, y: 2.2, w: 11, h: 1.9, fontSize: fit(s.title.length, [[30, 54], [60, 44], [100, 34]]), bold: true, color: "FFFFFF", fontFace: "Calibri", valign: "top" });
      if (s.subtitle) sl.addText(s.subtitle, { x: 1, y: 4.2, w: 11, h: 0.9, fontSize: 22, color: "E2E8F0", fontFace: "Calibri", valign: "top" });
      sl.addText(s.school || meta.school || "", { x: 1, y: 6.4, w: 11, h: 0.5, fontSize: 16, color: "CBD5E1", fontFace: "Calibri" });
      continue;
    }
    footer(sl, s.n);
    let y = head(sl, s);
    const H = 6.85 - y;
    if (s.layout === "bullets" || (s.layout === "figure" && !s.figure)) {
      const b = s.bullets || [];
      const fs = fit(b.join(" ").length, [[160, 30], [280, 26], [420, 22], [620, 19], [9999, 16]]);
      sl.addText(b.map((t) => ({ text: t, options: { bullet: { code: "25CF" }, paraSpaceAfter: 10, color: hex(T.ink) } })), { x: X, y, w: CW, h: H, fontSize: fs, fontFace: "Calibri", valign: "top" });
    } else if (s.layout === "question") {
      sl.addText("Think — pair — share", { x: 3.2, y: y + 1, w: 6.9, h: 1.2, fontSize: 30, bold: true, color: hex(T.dark), fill: { color: hex(T.soft) }, align: "center", fontFace: "Calibri" });
    } else if (s.layout === "vocab") {
      const rows = (s.rows || []).map((r: any) => [{ text: r.term, options: { bold: true, color: hex(T.dark), fill: { color: hex(T.soft) } } }, { text: r.meaning, options: { color: hex(T.ink) } }]);
      sl.addTable(rows, { x: X, y, w: CW, colW: [3.3, CW - 3.3], fontSize: 22, fontFace: "Calibri", border: { type: "solid", color: "E2E8F0", pt: 1 }, valign: "middle", rowH: Math.min(1.1, H / Math.max(1, rows.length)) });
    } else if (s.layout === "figure") {
      const img = s.figure ? await svgToPng(s.figure.svg) : null;
      const hasText = !!s.bullets?.length;
      if (hasText) sl.addText((s.bullets || []).map((t) => ({ text: t, options: { bullet: { code: "25CF" }, paraSpaceAfter: 8 } })), { x: X, y, w: CW * 0.5, h: H, fontSize: 20, fontFace: "Calibri", color: hex(T.ink), valign: "top" });
      if (img) {
        const boxW = hasText ? CW * 0.46 : CW, boxH = H - 0.4, k = Math.min(boxW / img.w, boxH / img.h), w = img.w * k, h = img.h * k;
        const bx = hasText ? X + CW * 0.54 : X + (CW - w) / 2;
        sl.addImage({ data: img.data, x: bx, y, w, h });
        if (s.figure?.caption) sl.addText(s.figure.caption, { x: bx, y: y + h, w, h: 0.35, fontSize: 12, color: "64748B", align: "center", fontFace: "Calibri" });
      }
    } else if (s.layout === "example") {
      const steps = s.steps || [];
      const fs = fit(steps.join(" ").length, [[160, 26], [300, 22], [500, 19], [9999, 16]]);
      sl.addText(steps.map((t, i) => ({ text: `${i + 1}.  ${t}`, options: { paraSpaceAfter: 8 } })), { x: X, y, w: s.figure ? CW * 0.6 : CW, h: H - 0.9, fontSize: fs, color: hex(T.ink), fontFace: "Calibri", valign: "top" });
      if (s.answer) sl.addText(`Answer: ${s.answer}`, { x: X, y: 6.85 - 0.75, w: Math.min(CW, 1.2 + s.answer.length * 0.14), h: 0.6, fontSize: 18, bold: true, color: "065F46", fill: { color: "ECFDF5" }, line: { color: "6EE7B7", width: 1 }, fontFace: "Calibri" });
      if (s.figure?.svg) { const img = await svgToPng(s.figure.svg); if (img) { const bw = CW * 0.36, k = Math.min(bw / img.w, (H - 0.2) / img.h); sl.addImage({ data: img.data, x: X + CW * 0.64, y, w: img.w * k, h: img.h * k }); } }
    } else if (s.layout === "activity") {
      sl.addText(s.body || "", { x: X, y, w: CW * 0.56, h: H, fontSize: fit((s.body || "").length, [[250, 22], [450, 19], [9999, 16]]), color: hex(T.ink), fontFace: "Calibri", valign: "top" });
      sl.addShape(pptx.ShapeType.roundRect, { x: X + CW * 0.6, y, w: CW * 0.4, h: H, fill: { color: hex(T.soft) }, line: { color: hex(T.soft) }, rectRadius: 0.15 });
      sl.addText([...(s.minutes ? [{ text: `${s.minutes} minutes`, options: { bold: true, color: hex(T.accent), breakLine: true, paraSpaceAfter: 10 } }] : []), ...(s.bullets || []).map((t) => ({ text: `✓  ${t}`, options: { paraSpaceAfter: 8, breakLine: true } }))], { x: X + CW * 0.6 + 0.25, y: y + 0.2, w: CW * 0.4 - 0.5, h: H - 0.4, fontSize: 16, color: hex(T.ink), fontFace: "Calibri", valign: "top" });
    } else if (s.layout === "questions" || s.layout === "homework") {
      const parts: any[] = [];
      if (s.layout === "homework" && s.body) parts.push({ text: `${s.body}${s.minutes ? ` (about ${s.minutes} min)` : ""}`, options: { italic: true, color: "475569", breakLine: true, paraSpaceAfter: 12 } });
      (s.questions || []).forEach((q, i) => {
        parts.push({ text: `${i + 1}.  ${q.question.replace(/\n/g, "  ")}`, options: { bold: false, breakLine: true, paraSpaceAfter: q.options ? 2 : 10 } });
        if (q.options) parts.push({ text: q.options.map((o, j) => `(${opt(j)}) ${o}`).join("      "), options: { color: "475569", breakLine: true, paraSpaceAfter: 10, indentLevel: 1 } });
      });
      const n = parts.reduce((a, p) => a + p.text.length, 0);
      sl.addText(parts, { x: X, y, w: CW, h: H, fontSize: fit(n, [[220, 26], [380, 22], [600, 19], [900, 16], [9999, 14]]), color: hex(T.ink), fontFace: "Calibri", valign: "top" });
    } else if (s.layout === "mistakes") {
      const rows = (s.rows || []).map((r: any) => [{ text: `✗  ${r.wrong}`, options: { color: "9F1239", fill: { color: "FFF1F2" } } }, { text: `✓  ${r.fix}`, options: { color: "065F46", fill: { color: "ECFDF5" } } }]);
      sl.addTable(rows, { x: X, y, w: CW, colW: [CW / 2, CW / 2], fontSize: 20, fontFace: "Calibri", border: { type: "solid", color: "FFFFFF", pt: 4 }, valign: "middle", rowH: Math.min(1.4, H / Math.max(1, rows.length)) });
    }
  }
  await pptx.writeFile({ fileName: `${fileName.replace(/[^\w\- ]+/g, "").trim() || "Lesson slides"}.pptx` });
}

/* ---------------- deck panel used in the conversion result ---------------- */
export function DeckPanel({ deck, meta, theme, onTheme, onPresent }: { deck: Slide[]; meta: DeckMeta; theme: string; onTheme: (t: string) => void; onPresent: (i: number) => void }) {
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[12px] font-semibold text-slate-500">Theme</span>
        {Object.entries(THEMES).map(([k, t]) => (
          <button key={k} onClick={() => onTheme(k)} className={cn("flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-semibold", theme === k ? "border-[#1E2A78] bg-[#EEF1FA] text-[#1E2A78]" : "border-slate-200 text-slate-600")}>
            <span className="h-3 w-3 rounded-full" style={{ background: t.dark }} /><span className="h-3 w-3 rounded-full" style={{ background: t.accent }} />{t.name}
          </button>
        ))}
        <div className="ml-auto flex gap-2">
          <button onClick={() => onPresent(0)} className="flex items-center gap-1.5 rounded-lg bg-[#1E2A78] px-3 py-2 text-[12.5px] font-bold text-white hover:bg-[#283a9c]"><Maximize2 className="h-4 w-4" />Present on smart board</button>
          <button disabled={busy} onClick={async () => { setBusy(true); setErr(""); try { await downloadPptx(deck, meta, theme, `${meta.plan_title || "Lesson"} - slides`); } catch (e: any) { setErr(e.message || "Could not build the file"); } finally { setBusy(false); } }}
            className="flex items-center gap-1.5 rounded-lg border border-[#1E2A78] px-3 py-2 text-[12.5px] font-bold text-[#1E2A78] hover:bg-[#EEF1FA] disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}Download PowerPoint (.pptx)</button>
        </div>
      </div>
      {err && <div className="rounded-lg bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{err}</div>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {deck.map((s, i) => (
          <button key={i} onClick={() => onPresent(i)} className="group text-left" data-testid="deck-thumb">
            <ScaledSlide s={s} theme={theme} meta={meta} total={deck.length} className="ring-1 ring-slate-200 transition group-hover:ring-2 group-hover:ring-[#1E2A78]" />
            <div className="mt-1 truncate text-[11px] text-slate-500">{s.n}. {s.kicker ? `${s.kicker} — ` : ""}{s.title}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
