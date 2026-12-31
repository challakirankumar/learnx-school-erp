"use client";
// Scan — take photos of paper pages with the phone or laptop camera (or pick photos), straighten and
// clean them up, and hand them back as one PDF, as images, or as a single image. Used beside every
// document upload so teachers and staff do not have to scan on a separate machine first.
import * as React from "react";
import { Camera, ImagePlus, RotateCw, Trash2, ChevronLeft, ChevronRight, ScanLine, Contrast } from "lucide-react";
import { Button, Modal, Banner } from "@/components/school/shared";
import { cn } from "@/lib/utils";

export type ScanOutput = "pdf" | "images" | "image";
type Page = { id: string; src: string; rotate: number; w: number; h: number };

const uid = () => Math.random().toString(36).slice(2, 10);
const loadImg = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("This photo could not be opened.")); i.src = src; });
const readUrl = (f: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(f); });

/** Draw a page rotated, scaled to at most `max` px on the long side, optionally as a clean black-on-white document. */
export async function renderPage(p: { src: string; rotate: number }, opts: { enhance?: boolean; max?: number; quality?: number; minWidth?: number } = {}) {
  const img = await loadImg(p.src);
  const max = opts.max ?? 2000;
  // shrink large photos; enlarge small ones when asked (text recognition needs letters ~30px tall)
  const up = opts.minWidth && img.naturalWidth < opts.minWidth ? Math.min(3, opts.minWidth / img.naturalWidth) : 1;
  const s = Math.min(up, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
  const turn = ((p.rotate % 360) + 360) % 360; const side = turn === 90 || turn === 270;
  const c = document.createElement("canvas"); c.width = side ? h : w; c.height = side ? w : h;
  const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.translate(c.width / 2, c.height / 2); g.rotate((turn * Math.PI) / 180); g.drawImage(img, -w / 2, -h / 2, w, h);
  if (opts.enhance) {
    const d = g.getImageData(0, 0, c.width, c.height); const a = d.data;
    // grey, then stretch contrast: the paper (the median brightness — most of a page is paper) becomes
    // white and the darkest ink becomes black. Ink is often under 5% of a page, so the dark end is
    // taken from the 0.5th percentile and never allowed to sit close to the paper level.
    const hist = new Uint32Array(256); const grey = new Uint8ClampedArray(a.length / 4);
    for (let i = 0, j = 0; i < a.length; i += 4, j++) { const v = (a[i] * 299 + a[i + 1] * 587 + a[i + 2] * 114) / 1000; grey[j] = v; hist[grey[j]]++; }
    const total = grey.length; const pctl = (q: number) => { let acc = 0; for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= total * q) return v; } return 255; };
    const hi = Math.max(60, pctl(0.5) - 8); let lo = pctl(0.005);
    if (hi - lo < 80) lo = Math.max(0, hi - 160);
    const span = hi - lo;
    for (let i = 0, j = 0; i < a.length; i += 4, j++) { let v = ((grey[j] - lo) / span) * 255; v = v < 0 ? 0 : v > 235 ? 255 : v; a[i] = a[i + 1] = a[i + 2] = v; }
    g.putImageData(d, 0, 0);
  }
  const blob: Blob = await new Promise((res) => c.toBlob((b) => res(b!), "image/jpeg", opts.quality ?? 0.85));
  return { blob, width: c.width, height: c.height };
}

/** A minimal PDF with one JPEG image per page (no library needed: JPEG goes in as DCTDecode). */
export async function jpegsToPdf(pages: { blob: Blob; width: number; height: number }[]) {
  const enc = new TextEncoder(); const parts: Uint8Array[] = []; const offsets: number[] = []; let len = 0;
  const push = (x: string | Uint8Array) => { const b = typeof x === "string" ? enc.encode(x) : x; parts.push(b); len += b.length; };
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const n = pages.length; const kids: string[] = [];
  // object ids: 1 catalog, 2 pages, then per page: page, image, contents
  const obj = (id: number, body: () => void) => { offsets[id] = len; push(`${id} 0 obj\n`); body(); push("\nendobj\n"); };
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  for (let i = 0; i < n; i++) kids.push(`${3 + i * 3} 0 R`);
  obj(2, () => push(`<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${n} >>`));
  for (let i = 0; i < n; i++) {
    const p = pages[i]; const pid = 3 + i * 3, iid = pid + 1, cid = pid + 2;
    // A4-ish: fit the image width to 595pt
    const W = 595, H = Math.round((p.height / p.width) * 595);
    obj(pid, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im${i} ${iid} 0 R >> >> /Contents ${cid} 0 R >>`));
    const bytes = new Uint8Array(await p.blob.arrayBuffer());
    obj(iid, () => { push(`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`); push(bytes); push("\nendstream"); });
    const cs = `q ${W} 0 0 ${H} 0 0 cm /Im${i} Do Q`;
    obj(cid, () => push(`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`));
  }
  const xref = len; const count = 3 + n * 3;
  push(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let id = 1; id < count; id++) push(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}

/** The scanning dialog. `onDone` receives Files in the chosen output form. */
export function ScanDialog({ open, onClose, onDone, output = "pdf", title = "Scan pages", name = "scan", maxPages = 20, hint }:
  { open: boolean; onClose: () => void; onDone: (files: File[], pages: { blob: Blob; width: number; height: number }[]) => void | Promise<void>; output?: ScanOutput; title?: string; name?: string; maxPages?: number; hint?: string }) {
  const [pages, setPages] = React.useState<Page[]>([]);
  const [cur, setCur] = React.useState(0);
  const [enhance, setEnhance] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const cam = React.useRef<HTMLInputElement>(null); const pick = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => { if (!open) { setPages([]); setCur(0); setErr(""); } }, [open]);
  const single = output === "image";
  const add = async (list: FileList | null) => {
    if (!list?.length) return; setErr("");
    const files = [...list].filter((f) => f.type.startsWith("image/"));
    if (!files.length) { setErr("Choose photos (JPG, PNG or HEIC from the camera)."); return; }
    const room = single ? 1 : Math.max(0, maxPages - pages.length);
    const next: Page[] = [];
    for (const f of files.slice(0, room)) {
      try { const src = await readUrl(f); const i = await loadImg(src); next.push({ id: uid(), src, rotate: 0, w: i.naturalWidth, h: i.naturalHeight }); }
      catch (e: any) { setErr(e.message); }
    }
    setPages((p) => { const all = single ? next : [...p, ...next]; setCur(Math.max(0, all.length - 1)); return all; });
    if (files.length > room) setErr(`Only ${single ? "one page" : `${maxPages} pages`} can be added.`);
  };
  const p = pages[cur];
  const move = (d: number) => setPages((ps) => { const j = cur + d; if (j < 0 || j >= ps.length) return ps; const x = [...ps]; [x[cur], x[j]] = [x[j], x[cur]]; setCur(j); return x; });
  const finish = async () => {
    if (!pages.length) return; setBusy(true); setErr("");
    try {
      const rendered: { blob: Blob; width: number; height: number }[] = [];
      for (const pg of pages) rendered.push(await renderPage(pg, { enhance }));
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
      let files: File[];
      if (output === "pdf") files = [new File([await jpegsToPdf(rendered)], `${name}-${stamp}.pdf`, { type: "application/pdf" })];
      else files = rendered.map((r, i) => new File([r.blob], `${name}-${stamp}${rendered.length > 1 ? `-p${i + 1}` : ""}.jpg`, { type: "image/jpeg" }));
      await onDone(files, rendered); onClose();
    } catch (e: any) { setErr(e.message || "The pages could not be prepared."); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} eyebrow="Scan with camera" title={title} wide
      footer={<><span className="mr-auto text-[12px] text-slate-500">{pages.length ? `${pages.length} page${pages.length === 1 ? "" : "s"}${output === "pdf" ? " · saved as one PDF" : ""}` : "No pages yet"}</span>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button icon={ScanLine} disabled={!pages.length || busy} onClick={finish}>{busy ? "Preparing…" : output === "pdf" ? "Use scan (PDF)" : "Use scan"}</Button></>}>
      {err && <div className="mb-3"><Banner tone="warn">{err}</Banner></div>}
      <div className="flex flex-wrap items-center gap-2">
        <Button icon={Camera} onClick={() => cam.current?.click()}>{pages.length && !single ? "Add page with camera" : "Take photo"}</Button>
        <Button variant="outline" icon={ImagePlus} onClick={() => pick.current?.click()}>Choose photos</Button>
        <label className="ml-auto inline-flex cursor-pointer items-center gap-2 rounded-lg border border-lx-border px-2.5 py-1.5 text-[12.5px] font-medium text-lx-navy">
          <input type="checkbox" checked={enhance} onChange={(e) => setEnhance(e.target.checked)} /><Contrast className="h-3.5 w-3.5" />Document mode (clean black &amp; white)
        </label>
        <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        <input ref={pick} type="file" accept="image/*" multiple={!single} className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      </div>
      <p className="mt-2 text-[12px] text-slate-500">{hint || "Lay the page flat in good light and fill the frame. On a phone the camera opens directly; on a laptop you can also choose photos you already took."}</p>
      {p ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_150px]">
          <div className="flex min-h-[260px] items-center justify-center overflow-hidden rounded-xl border border-lx-border bg-slate-50 p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.src} alt={`Page ${cur + 1}`} className={cn("max-h-[46vh] max-w-full object-contain transition-transform", enhance && "contrast-125 grayscale")} style={{ transform: `rotate(${p.rotate}deg)` }} />
          </div>
          <div className="space-y-2">
            <div className="text-[12px] font-semibold text-lx-navy">Page {cur + 1} of {pages.length}</div>
            <Button size="sm" variant="outline" icon={RotateCw} className="w-full" onClick={() => setPages((ps) => ps.map((x, i) => i === cur ? { ...x, rotate: x.rotate + 90 } : x))}>Rotate</Button>
            {!single && <div className="flex gap-1.5"><Button size="sm" variant="outline" icon={ChevronLeft} disabled={cur === 0} onClick={() => move(-1)}>Up</Button><Button size="sm" variant="outline" icon={ChevronRight} disabled={cur === pages.length - 1} onClick={() => move(1)}>Down</Button></div>}
            <Button size="sm" variant="dangerOutline" icon={Trash2} className="w-full" onClick={() => setPages((ps) => { const x = ps.filter((_, i) => i !== cur); setCur(Math.max(0, Math.min(cur, x.length - 1))); return x; })}>Remove page</Button>
          </div>
        </div>
      ) : (
        <button onClick={() => cam.current?.click()} className="mt-3 flex h-48 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-lx-border text-slate-500 hover:border-lx-primary hover:text-lx-primary">
          <Camera className="h-7 w-7" /><span className="text-[13px] font-semibold">Take a photo of the first page</span>
        </button>
      )}
      {pages.length > 1 && (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {pages.map((x, i) => (
            <button key={x.id} onClick={() => setCur(i)} className={cn("relative h-20 w-16 shrink-0 overflow-hidden rounded-md border-2 bg-white", i === cur ? "border-lx-primary" : "border-transparent")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={x.src} alt="" className="h-full w-full object-cover" style={{ transform: `rotate(${x.rotate}deg)` }} />
              <span className="absolute bottom-0 right-0 rounded-tl bg-black/60 px-1 text-[10px] font-bold text-white">{i + 1}</span>
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}

/** A "Scan" button that opens the dialog and passes the result on, for use beside an Upload button. */
export function ScanButton({ onFiles, output = "pdf", label = "Scan", size = "sm", variant = "outline", title, name, hint, disabled, className }:
  { onFiles: (files: File[]) => void | Promise<void>; output?: ScanOutput; label?: string; size?: "sm" | "md"; variant?: "primary" | "outline" | "soft" | "ghost"; title?: string; name?: string; hint?: string; disabled?: boolean; className?: string }) {
  const [open, setOpen] = React.useState(false);
  return <>
    <Button type="button" size={size} variant={variant} icon={ScanLine} disabled={disabled} className={className} onClick={() => setOpen(true)}>{label}</Button>
    {open && <ScanDialog open onClose={() => setOpen(false)} onDone={(f) => onFiles(f)} output={output} title={title} name={name} hint={hint} />}
  </>;
}
