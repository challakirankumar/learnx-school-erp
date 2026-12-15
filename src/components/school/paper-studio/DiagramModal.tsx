"use client";
import React from "react";
import { Brush, Circle as CircleIcon, Eraser, ImagePlus, Library, Loader2, Minus, MoveRight, PenLine, RotateCcw, Square, Trash2, Type, Upload, Wand2 } from "lucide-react";
import { Banner, Button, Field, inputCls, LoadingSkeleton, Modal } from "../shared";
import { Segmented, fileToDataUrl, ps } from "./common";
import type { Item } from "./render";
import { cn } from "@/lib/utils";

type Figure = NonNullable<Item["figure"]>;
const ICONS = ["apple", "star", "ball", "fish", "flower", "balloon", "pencil", "tree", "kite", "heart"];
const SHAPES = "circle, triangle, square, rectangle, oval, star, pentagon, hexagon";

/** Diagram tool for one question: library diagram, uploaded image or a drawing, plus question drafts from the figure. */
export function DiagramModal({ open, onClose, item, onInsert, onDrafts }: {
  open: boolean; onClose: () => void; item: Item | null;
  onInsert: (fig: Figure | null) => void;
  onDrafts: (drafts: any[], fig: Figure) => void;
}) {
  const [tab, setTab] = React.useState<"library" | "upload" | "draw">("library");
  const [lib, setLib] = React.useState<any[] | null>(null);
  const [sel, setSel] = React.useState<any>(null);
  const [params, setParams] = React.useState<Record<string, any>>({});
  const [svg, setSvg] = React.useState("");
  const [dataUrl, setDataUrl] = React.useState("");
  const [caption, setCaption] = React.useState("");
  const [width, setWidth] = React.useState(60);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [group, setGroup] = React.useState("");
  const drawRef = React.useRef<DrawHandle>(null);

  React.useEffect(() => {
    if (!open) return;
    setErr(""); setBusy(false);
    const f = item?.figure;
    setCaption(f?.caption || ""); setWidth(f?.width || 60);
    setDataUrl(f?.kind === "upload" ? f.dataUrl || "" : "");
    setTab(f?.kind === "upload" ? "upload" : f?.kind === "drawing" ? "draw" : "library");
    if (f?.kind !== "library") setSel(null);
    else if (lib) { const d = lib.find((x) => x.id === f.id); if (d) { setSel(d); setSvg(f.svg || d.svg); } }
    if (!lib) ps<any[]>("/diagrams").then((d) => { setLib(d); setGroup(d[0]?.group || ""); }).catch((e) => setErr(e.message));
     
  }, [open]);

  const choose = (d: any) => { setSel(d); setParams(JSON.parse(JSON.stringify(d.params || {}))); setSvg(d.svg); if (!caption) setCaption(""); };
  React.useEffect(() => {
    if (!sel) return;
    const t = setTimeout(() => { ps("/diagrams/render", "POST", { id: sel.id, params }).then((d) => setSvg(d.svg)).catch((e) => setErr(e.message)); }, 250);
    return () => clearTimeout(t);
  }, [sel, params]);

  async function figure(): Promise<Figure | null> {
    if (tab === "library") return sel ? { kind: "library", id: sel.id, svg, caption, width } : null;
    if (tab === "upload") return dataUrl ? { kind: "upload", dataUrl, caption, width } : null;
    const url = drawRef.current?.toDataUrl();
    return url ? { kind: "drawing", dataUrl: url, caption, width } : null;
  }
  async function insert() {
    const f = await figure();
    if (!f) return setErr(tab === "library" ? "Choose a diagram from the library." : tab === "upload" ? "Upload an image first." : "Draw something first.");
    onInsert(f);
  }
  async function drafts() {
    const f = await figure();
    if (!f) return setErr("Choose, upload or draw a figure first.");
    setBusy(true); setErr("");
    try {
      const d = await ps<any>("/diagrams/drafts", "POST", { id: tab === "library" ? sel?.id : undefined, params, caption: caption || (tab === "library" ? `the ${String(sel?.name || "figure").toLowerCase()}` : "the figure") });
      onDrafts(d.drafts, f);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  const groups = Array.from(new Set((lib || []).map((d) => d.group)));
  return (
    <Modal open={open} onClose={onClose} wide eyebrow="Question actions" title="Diagram"
      footer={<>
        {item?.figure && <Button variant="dangerOutline" icon={Trash2} onClick={() => onInsert(null)} className="mr-auto">Remove figure</Button>}
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="soft" icon={busy ? Loader2 : Wand2} disabled={busy} onClick={drafts}>Questions from figure</Button>
        <Button icon={ImagePlus} onClick={insert}>Insert into question</Button>
      </>}>
      <div className="space-y-3">
        <Segmented value={tab} onChange={(v) => { setTab(v); setErr(""); }} options={[
          { value: "library", label: <span className="flex items-center gap-1.5"><Library className="h-3.5 w-3.5" />Library</span> },
          { value: "upload", label: <span className="flex items-center gap-1.5"><Upload className="h-3.5 w-3.5" />Upload image</span> },
          { value: "draw", label: <span className="flex items-center gap-1.5"><Brush className="h-3.5 w-3.5" />Draw</span> },
        ]} />
        {err && <Banner tone="danger">{err}</Banner>}

        {tab === "library" && (!lib ? <LoadingSkeleton rows={3} /> : (
          <div className="grid gap-3 md:grid-cols-[1fr_260px]">
            <div>
              <div className="mb-2 flex flex-wrap gap-1">
                {groups.map((g) => <button key={g} onClick={() => setGroup(g)} className={cn("rounded-full px-2.5 py-1 text-[11.5px] font-semibold", group === g ? "bg-[#1E2A78] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>{g}</button>)}
              </div>
              <div className="grid max-h-[340px] grid-cols-3 gap-2 overflow-y-auto pr-1 lx-scroll sm:grid-cols-4">
                {lib.filter((d) => d.group === group).map((d) => (
                  <button key={d.id} type="button" onClick={() => choose(d)} title={d.name}
                    className={cn("flex flex-col items-center gap-1 rounded-xl border bg-white p-2 transition-all", sel?.id === d.id ? "border-[#1E2A78] ring-2 ring-[#1E2A78]/20" : "border-lx-border hover:border-[#9AA6CF]")}>
                    <div className="flex h-16 w-full items-center justify-center overflow-hidden [&_svg]:max-h-16 [&_svg]:max-w-full" dangerouslySetInnerHTML={{ __html: d.svg }} />
                    <span className="line-clamp-2 text-center text-[11px] font-medium text-lx-navy">{d.name}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-lx-border bg-[#FAFBFE] p-3">
              {!sel ? <p className="text-[12px] text-slate-500">Choose a diagram. You can change its numbers and labels here before inserting it.</p> : (
                <div className="space-y-2">
                  <div className="text-[12.5px] font-bold text-[#0B1020]">{sel.name}</div>
                  <div className="flex min-h-28 items-center justify-center rounded-lg bg-white p-2 [&_svg]:max-h-44 [&_svg]:max-w-full" dangerouslySetInnerHTML={{ __html: svg }} />
                  {Object.entries(params).map(([k, v]) => <ParamInput key={k} k={k} v={v} onChange={(nv) => setParams((p) => ({ ...p, [k]: nv }))} />)}
                  {sel.labels && <p className="text-[11px] text-slate-500">Labels: {Object.entries(sel.labels).map(([a, b]) => `${a} – ${b}`).join(", ")}</p>}
                </div>
              )}
            </div>
          </div>
        ))}

        {tab === "upload" && (
          <div className="grid gap-3 md:grid-cols-[1fr_1fr]">
            <label className="flex min-h-48 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#B9C3E2] bg-[#F7F9FE] p-4 text-center hover:border-[#1E2A78]"
              onDragOver={(e) => e.preventDefault()}
              onDrop={async (e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) try { setDataUrl(await fileToDataUrl(f)); setErr(""); } catch (x: any) { setErr(x.message); } }}>
              <Upload className="h-7 w-7 text-[#1E2A78]" />
              <span className="text-[13px] font-semibold text-lx-navy">Drop an image here or click to choose</span>
              <span className="text-[11.5px] text-slate-500">PNG, JPG or SVG — a textbook figure, a photo of a hand drawing, a map, a graph…</span>
              <input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) try { setDataUrl(await fileToDataUrl(f)); setErr(""); } catch (x: any) { setErr(x.message); } }} />
            </label>
            <div className="flex min-h-48 items-center justify-center rounded-xl border border-lx-border bg-white p-2">
              {dataUrl ? <img src={dataUrl} alt="Uploaded figure" className="max-h-64 max-w-full object-contain" /> : <span className="text-[12px] text-slate-400">Preview</span>}
            </div>
          </div>
        )}

        {tab === "draw" && <DrawPad ref={drawRef} initial={item?.figure?.kind === "drawing" ? item.figure.dataUrl : undefined} />}

        <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
          <Field label="Caption (optional)" hint="Printed under the figure, e.g. Fig. 1: Parts of a flower"><input className={inputCls} value={caption} onChange={(e) => setCaption(e.target.value)} /></Field>
          <Field label={`Size on the page — ${width}%`}><input type="range" min={25} max={100} step={5} value={width} onChange={(e) => setWidth(+e.target.value)} className="mt-2 w-full accent-[#1E2A78]" /></Field>
        </div>
        <p className="text-[11.5px] text-slate-500"><b>Insert into question</b> adds the figure to the selected question. <b>Questions from figure</b> drafts ready questions about it — labelled science diagrams come with exact answers; for uploads and drawings the drafts are marked for you to check.</p>
      </div>
    </Modal>
  );
}

function ParamInput({ k, v, onChange }: { k: string; v: any; onChange: (v: any) => void }) {
  const label = ({ n: "Number", a: "Group A / side a", b: "Group B / side b", c: "Side c", h: "Hours / height", m: "Minutes", d: "Parts", deg: "Degrees", t: "Temperature", r: "Radius", l: "Length", w: "Width", from: "From", to: "To", step: "Step", blanks: "Blanks at", values: "Values", labels: "Labels", list: "Shapes", icon: "Picture", kind: "Style", title: "Title", unit: "Unit", angles: "Angles (use ? for unknown)", points: "Points (x,y,label; …)" } as any)[k] || k;
  let input: React.ReactNode;
  if (k === "icon") input = <select className={cn(inputCls, "h-8")} value={v} onChange={(e) => onChange(e.target.value)}>{ICONS.map((i) => <option key={i}>{i}</option>)}</select>;
  else if (k === "kind") input = <select className={cn(inputCls, "h-8")} value={v} onChange={(e) => onChange(e.target.value)}><option value="circle">circle</option><option value="bar">bar</option></select>;
  else if (k === "points") input = <input className={cn(inputCls, "h-8")} defaultValue={(v || []).map((p: any) => `${p.x},${p.y},${p.label || ""}`).join("; ")} onBlur={(e) => onChange(e.target.value.split(";").map((s) => s.trim()).filter(Boolean).map((s) => { const [x, y, label] = s.split(",").map((z) => z.trim()); return { x: +x || 0, y: +y || 0, label: label || "" }; }))} />;
  else if (Array.isArray(v)) {
    const nums = v.every((x) => typeof x === "number" || x === null);
    input = <input className={cn(inputCls, "h-8")} defaultValue={v.map((x) => (x === null ? "?" : x)).join(", ")} placeholder={k === "list" ? SHAPES : ""}
      onBlur={(e) => onChange(e.target.value.split(",").map((s) => s.trim()).filter(Boolean).map((s) => (nums ? (s === "?" ? null : +s || 0) : s)))} />;
  } else if (typeof v === "number") input = <input type="number" className={cn(inputCls, "h-8")} value={v} onChange={(e) => onChange(+e.target.value || 0)} />;
  else input = <input className={cn(inputCls, "h-8")} value={v ?? ""} onChange={(e) => onChange(e.target.value)} />;
  return <label className="block text-[11.5px] font-medium text-slate-600">{label}{input}</label>;
}

/* ---------------- drawing pad ---------------- */
type DrawHandle = { toDataUrl: () => string | null };
type Tool = "pen" | "line" | "arrow" | "rect" | "circle" | "text" | "eraser";
const DrawPad = React.forwardRef<DrawHandle, { initial?: string }>(function DrawPad({ initial }, ref) {
  const cv = React.useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = React.useState<Tool>("pen");
  const [color, setColor] = React.useState("#111111");
  const [size, setSize] = React.useState(3);
  const hist = React.useRef<ImageData[]>([]);
  const start = React.useRef<{ x: number; y: number; snap: ImageData } | null>(null);
  const dirty = React.useRef(false);

  React.useEffect(() => {
    const c = cv.current!, g = c.getContext("2d")!;
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    if (initial) { const im = new Image(); im.onload = () => { g.drawImage(im, 0, 0, c.width, c.height); dirty.current = true; }; im.src = initial; }
  }, [initial]);
  React.useImperativeHandle(ref, () => ({ toDataUrl: () => (dirty.current ? trim(cv.current!) : null) }));

  const pos = (e: React.PointerEvent) => { const r = cv.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) * cv.current!.width) / r.width, y: ((e.clientY - r.top) * cv.current!.height) / r.height }; };
  const ctx = () => { const g = cv.current!.getContext("2d")!; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = tool === "eraser" ? "#fff" : color; g.fillStyle = color; g.lineWidth = tool === "eraser" ? size * 5 : size; return g; };
  function down(e: React.PointerEvent) {
    const c = cv.current!, g = ctx(), p = pos(e);
    hist.current.push(g.getImageData(0, 0, c.width, c.height)); if (hist.current.length > 30) hist.current.shift();
    if (tool === "text") {
      const t = window.prompt("Text or label to place here:");
      if (t) { g.font = `${12 + size * 3}px Arial`; g.fillText(t, p.x, p.y); dirty.current = true; }
      return;
    }
    (e.target as Element).setPointerCapture(e.pointerId);
    start.current = { ...p, snap: g.getImageData(0, 0, c.width, c.height) };
    if (tool === "pen" || tool === "eraser") { g.beginPath(); g.moveTo(p.x, p.y); }
  }
  function move(e: React.PointerEvent) {
    if (!start.current) return;
    const g = ctx(), p = pos(e), s = start.current;
    dirty.current = true;
    if (tool === "pen" || tool === "eraser") { g.lineTo(p.x, p.y); g.stroke(); return; }
    g.putImageData(s.snap, 0, 0);
    g.beginPath();
    if (tool === "line" || tool === "arrow") {
      g.moveTo(s.x, s.y); g.lineTo(p.x, p.y); g.stroke();
      if (tool === "arrow") { const a = Math.atan2(p.y - s.y, p.x - s.x), L = 10 + size * 2; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - L * Math.cos(a - 0.45), p.y - L * Math.sin(a - 0.45)); g.lineTo(p.x - L * Math.cos(a + 0.45), p.y - L * Math.sin(a + 0.45)); g.closePath(); g.fill(); }
    } else if (tool === "rect") g.strokeRect(s.x, s.y, p.x - s.x, p.y - s.y);
    else if (tool === "circle") { g.ellipse((s.x + p.x) / 2, (s.y + p.y) / 2, Math.abs(p.x - s.x) / 2, Math.abs(p.y - s.y) / 2, 0, 0, Math.PI * 2); g.stroke(); }
  }
  const up = () => { start.current = null; };
  const undo = () => { const h = hist.current.pop(); if (h) cv.current!.getContext("2d")!.putImageData(h, 0, 0); };
  const clear = () => { const c = cv.current!, g = c.getContext("2d")!; hist.current.push(g.getImageData(0, 0, c.width, c.height)); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); dirty.current = false; };

  const tools: { t: Tool; i: any; l: string }[] = [
    { t: "pen", i: PenLine, l: "Pen" }, { t: "line", i: Minus, l: "Line" }, { t: "arrow", i: MoveRight, l: "Arrow (for labels)" }, { t: "rect", i: Square, l: "Rectangle" },
    { t: "circle", i: CircleIcon, l: "Circle / oval" }, { t: "text", i: Type, l: "Text / label" }, { t: "eraser", i: Eraser, l: "Eraser" },
  ];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {tools.map((x) => (
          <button key={x.t} type="button" title={x.l} aria-label={x.l} aria-pressed={tool === x.t} onClick={() => setTool(x.t)}
            className={cn("flex h-8 w-8 items-center justify-center rounded-lg border", tool === x.t ? "border-[#1E2A78] bg-[#1E2A78] text-white" : "border-lx-border bg-white text-lx-navy hover:bg-slate-50")}>
            <x.i className="h-4 w-4" />
          </button>
        ))}
        <span className="mx-1 h-6 w-px bg-slate-200" />
        {["#111111", "#1E40AF", "#B91C1C", "#047857", "#B45309"].map((c) => (
          <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => setColor(c)} className={cn("h-6 w-6 rounded-full border-2", color === c ? "border-[#1E2A78] ring-2 ring-[#1E2A78]/25" : "border-white shadow")} style={{ background: c }} />
        ))}
        <label className="ml-1 flex items-center gap-1 text-[11.5px] text-slate-600">Size<input type="range" min={1} max={8} value={size} onChange={(e) => setSize(+e.target.value)} className="w-20 accent-[#1E2A78]" /></label>
        <span className="ml-auto flex gap-1">
          <Button size="sm" variant="outline" icon={RotateCcw} onClick={undo}>Undo</Button>
          <Button size="sm" variant="outline" icon={Trash2} onClick={clear}>Clear</Button>
        </span>
      </div>
      <canvas ref={cv} width={760} height={380} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up}
        className="w-full touch-none rounded-xl border border-lx-border bg-white shadow-inner" style={{ cursor: tool === "text" ? "text" : "crosshair", aspectRatio: "2 / 1" }} />
      <p className="text-[11.5px] text-slate-500">Draw shapes, number lines, simple apparatus or label arrows. Use the Text tool to add labels such as A, B, C. Works with a mouse, a stylus or a finger.</p>
    </div>
  );
});

/** Crop the white border so the figure sits snugly on the page. */
function trim(c: HTMLCanvasElement) {
  const g = c.getContext("2d")!, { width: w, height: h } = c, d = g.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const i = (y * w + x) * 4; if (d[i] < 245 || d[i + 1] < 245 || d[i + 2] < 245) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  if (x1 <= x0 || y1 <= y0) return null;
  const pad = 12; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w, x1 + pad); y1 = Math.min(h, y1 + pad);
  const o = document.createElement("canvas"); o.width = x1 - x0; o.height = y1 - y0;
  o.getContext("2d")!.drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
  return o.toDataURL("image/png");
}
