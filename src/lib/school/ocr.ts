// Reading marks sheets from photos.
//  1. readImages(): on-device text recognition (Tesseract, served from /ocr — no outside service).
//     Printed and neatly written digits read well; joined-up handwriting reads poorly, so every
//     value is shown for review with its confidence before anything is filled in.
//  2. parseMarks(): match each line to a learner (admission no → name → roll no) and read the
//     marks on that line in column order, checking each against the column's maximum.

export type OcrLine = { text: string; conf: number };
export type Learner = { id: number; name: string; roll_no?: number | null; admission_no?: string | null };
export type ScoreCol = { key: string; label: string; max: number };
export type ParsedRow = {
  student_id: number | null; name: string | null; matched_by: "admission no" | "name" | "roll no" | "row order" | null;
  values: Record<string, string>; conf: number; issues: string[]; raw: string; line_conf: number;
};

let workerP: Promise<any> | null = null;
async function worker(onProgress?: (p: number, stage: string) => void) {
  if (!workerP) {
    workerP = (async () => {
      const T: any = await import("tesseract.js");
      const create = T.createWorker || T.default?.createWorker;
      return create("eng", 1, {
        workerPath: "/ocr/worker.min.js", corePath: "/ocr/", langPath: "/ocr/lang", gzip: true,
        logger: (m: any) => progressCb?.(typeof m.progress === "number" ? m.progress : 0, String(m.status || "")),
      });
    })().catch((e) => { workerP = null; throw e; });
  }
  progressCb = onProgress || null;
  return workerP;
}
let progressCb: ((p: number, stage: string) => void) | null = null;

/** Recognise text on each image (Blobs/Files/data URLs). Returns lines with confidence 0–100. */
export async function readImages(images: (Blob | string)[], onProgress?: (p: number, stage: string) => void): Promise<{ lines: OcrLine[]; text: string; conf: number }> {
  const w = await worker(onProgress);
  const lines: OcrLine[] = []; let text = ""; let confSum = 0;
  for (let i = 0; i < images.length; i++) {
    onProgress?.(i / images.length, `Reading page ${i + 1} of ${images.length}`);
    const { data } = await w.recognize(images[i], {}, { text: true, blocks: true });
    text += (text ? "\n" : "") + (data.text || "");
    confSum += Number(data.confidence) || 0;
    const blocks = data.blocks || [];
    let got = 0;
    for (const b of blocks) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
      const t = String(l.text || "").replace(/\s+/g, " ").trim(); if (t) { lines.push({ text: t, conf: Math.round(Number(l.confidence) || 0) }); got++; }
    }
    if (!got) for (const t of String(data.text || "").split(/\n/)) if (t.trim()) lines.push({ text: t.trim(), conf: Math.round(Number(data.confidence) || 0) });
  }
  onProgress?.(1, "Done");
  return { lines, text, conf: images.length ? Math.round(confSum / images.length) : 0 };
}

/* ───────── matching ───────── */
const normId = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
const words = (s: string) => s.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter((w) => w.length >= 2);
function lev(a: string, b: string) {
  if (a === b) return 0; const m = a.length, n = b.length; if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[n];
}
const close = (a: string, b: string) => a === b || (a.length >= 4 && b.length >= 4 && lev(a, b) <= (Math.max(a.length, b.length) >= 7 ? 2 : 1));
function nameScore(lineWords: string[], name: string, lineLetters = "") {
  const nw = words(name); if (!nw.length) return 0;
  let hit = 0; for (const w of nw) if (lineWords.some((x) => close(x, w))) hit++;
  const byWords = hit / nw.length;
  if (byWords >= 0.99 || !lineLetters) return byWords;
  // OCR often drops the space between first and last name ("AishaChauhan"): compare the letters alone
  const nc = nw.join(""); if (nc.length < 6 || lineLetters.length < nc.length - 1) return byWords;
  if (lineLetters.includes(nc)) return 0.98;
  const tol = nc.length >= 9 ? 2 : 1; let best = 99;
  for (let i = 0; i + nc.length - 1 <= lineLetters.length && best > 0; i++) for (const L of [nc.length - 1, nc.length, nc.length + 1]) {
    if (i + L > lineLetters.length) continue; best = Math.min(best, lev(lineLetters.slice(i, i + L), nc));
  }
  return best <= tol ? Math.max(byWords, 0.9) : byWords;
}
/** OCR often reads digits as letters: O→0, l/I/|→1, S→5, B→8, Z→2 — only inside number-like tokens. */
function fixDigits(t: string) {
  if (!/\d/.test(t) && !/^[OoIlSBZ]{1,3}$/.test(t)) return t;
  return t.replace(/[Oo]/g, "0").replace(/[Il|]/g, "1").replace(/S/g, "5").replace(/B/g, "8").replace(/Z/g, "2").replace(/,/g, ".");
}

export function parseMarks(lines: OcrLine[], learners: Learner[], cols: ScoreCol[], opts: { byOrder?: boolean } = {}): { rows: ParsedRow[]; unmatched: ParsedRow[] } {
  const byAdm = new Map(learners.filter((l) => l.admission_no).map((l) => [normId(String(l.admission_no)), l]));
  const byRoll = new Map(learners.filter((l) => l.roll_no != null).map((l) => [Number(l.roll_no), l]));
  const out: ParsedRow[] = []; const unmatched: ParsedRow[] = [];
  const used = new Set<number>();
  let orderIdx = 0;
  for (const ln of lines) {
    const raw = ln.text; const toks = raw.split(/\s+/).filter(Boolean);
    if (!toks.some((t) => /\d|^(abs?|ab|ex|a)$/i.test(t))) continue; // headings and stray text
    let who: Learner | null = null; let by: ParsedRow["matched_by"] = null; let mconf = 0;
    const consumed = new Set<number>();
    // admission no (e.g. SOHS20263272) anywhere on the line
    toks.forEach((t, i) => { if (who) return; const k = normId(t); if (k.length >= 5 && /[A-Z]/.test(k) && /\d/.test(k)) { const l = byAdm.get(k); if (l) { who = l; by = "admission no"; mconf = 1; consumed.add(i); } } });
    // name
    if (!who) {
      const lw = words(raw); const letters = raw.toLowerCase().replace(/[^a-z]/g, ""); let best: Learner | null = null, bs = 0, second = 0;
      for (const l of learners) { const s = nameScore(lw, l.name, letters); if (s > bs) { second = bs; bs = s; best = l; } else if (s > second) second = s; }
      if (best && bs >= 0.5 && bs > second) { who = best; by = "name"; mconf = bs >= 0.99 ? 0.95 : 0.75; }
    }
    if (who) toks.forEach((t, i) => { if (/[a-z]{2,}/i.test(t) && !/^(abs?|ex)$/i.test(t)) consumed.add(i); });
    // roll number at the start of the line
    if (!who && /^\d{1,3}[.)]?$/.test(toks[0] || "")) { const l = byRoll.get(Number(toks[0].replace(/\D/g, ""))); if (l) { who = l; by = "roll no"; consumed.add(0);
      // the roll number agrees with a name that is partly readable (first name or surname) → more certain
      const letters = raw.toLowerCase().replace(/[^a-z]/g, ""); const parts = words(l.name).filter((w) => w.length >= 4);
      mconf = parts.some((w) => letters.includes(w)) ? 0.85 : 0.6; } }
    else if (who && /^\d{1,3}[.)]?$/.test(toks[0] || "") && (who as Learner).roll_no === Number(toks[0].replace(/\D/g, ""))) consumed.add(0);
    if (/^\d{1,3}[.)]?$/.test(toks[0] || "") && /[a-z]{2,}/i.test(toks[1] || "")) consumed.add(0); // a serial/roll column before the name
    if (!who) toks.forEach((t, i) => { if (/[a-z]{3,}/i.test(t) && !/^(abs?|ex|absent|exempt)$/i.test(t)) consumed.add(i); });
    if (!who && opts.byOrder && orderIdx < learners.length) { who = learners[orderIdx]; by = "row order"; mconf = 0.4; }
    // values, in column order
    const vals: string[] = [];
    toks.forEach((t, i) => {
      if (consumed.has(i)) return;
      if (/^(abs?|ab|absent)$/i.test(t)) { vals.push("ABS"); return; }
      if (/^(ex|exempt)$/i.test(t)) { vals.push("EX"); return; }
      const bare = t.replace(/[()[\]:;*"'“”]/g, "");
      if (!/^[\dOoIlSBZ|.,/]+$/.test(bare) || (!/\d/.test(bare) && !/^[Oo]$/.test(bare))) return; // a word, not a mark
      const f = fixDigits(bare);
      const m = f.match(/^(\d{1,3}(?:\.\d{1,2})?)(?:\/\d{1,3})?$/); if (m) vals.push(m[1]);
    });
    const issues: string[] = []; const values: Record<string, string> = {};
    cols.forEach((c, i) => {
      const v = vals[i]; if (v == null) return;
      if (v === "ABS" || v === "EX") { values[c.key] = v; return; }
      const n = Number(v);
      if (n > c.max) {
        // "185" for 18.5 is a common misread of a decimal point
        if (n / 10 <= c.max && /^\d{2,3}$/.test(v)) { values[c.key] = String(n / 10); issues.push(`${c.label}: read “${v}”, used ${n / 10} — please check`); }
        else issues.push(`${c.label}: “${v}” is above the maximum ${c.max}`);
      } else values[c.key] = v;
    });
    if (vals.length > cols.length) issues.push(`${vals.length - cols.length} extra number(s) on this line were ignored (a total column?)`);
    if (vals.length && vals.length < cols.length) issues.push(`Only ${vals.length} of ${cols.length} marks found`);
    const conf = Math.round(mconf * Math.min(100, ln.conf || 60));
    const row: ParsedRow = { student_id: who ? (who as Learner).id : null, name: who ? (who as Learner).name : null, matched_by: by, values, conf, issues, raw, line_conf: ln.conf };
    if (!who || !Object.keys(values).length && !vals.length) {
      // a heading such as "Grade 8 E Social Studies" has words and a stray number: not a learner's line
      const heading = words(raw).length >= 3 && vals.length < Math.max(2, Math.ceil(cols.length / 2));
      if (vals.length && !heading) unmatched.push(row); continue;
    }
    if (used.has(row.student_id!)) { row.issues.push("This learner appears on more than one line"); }
    used.add(row.student_id!); out.push(row); orderIdx++;
  }
  return { rows: out, unmatched };
}

/** Rows from a server reader ({roll, admission_no, name, values[]}) — the learner is matched the same way,
 *  the values are taken by position (null stays empty). */
export function mapServerRows(rows: any[], learners: Learner[], cols: ScoreCol[]) {
  const out: ParsedRow[] = []; const unmatched: ParsedRow[] = [];
  for (const r of rows) {
    const id = [r.roll, r.admission_no, r.name].filter((x) => x != null && String(x).trim()).join(" ");
    const m = parseMarks([{ text: `${id} 0`, conf: Number(r.confidence) || 80 }], learners, []).rows[0];
    const values: Record<string, string> = {}; const issues: string[] = [];
    (Array.isArray(r.values) ? r.values : []).forEach((v: any, i: number) => {
      const c = cols[i]; if (!c || v == null || String(v).trim() === "") return;
      const x = String(v).trim().toUpperCase();
      if (/^(ABS?|AB|ABSENT)$/.test(x)) values[c.key] = "ABS"; else if (/^(EX|EXEMPT)$/.test(x)) values[c.key] = "EX";
      else if (!Number.isNaN(Number(x)) && Number(x) >= 0 && Number(x) <= c.max) values[c.key] = String(Number(x));
      else issues.push(`${c.label}: “${v}” is not a valid mark (max ${c.max})`);
    });
    const row: ParsedRow = { student_id: m?.student_id ?? null, name: m?.name ?? null, matched_by: m?.matched_by ?? null, values, issues,
      conf: Math.round((m ? (m.conf || 0) : 0)), raw: `${id} ${(r.values || []).join(" ")}`, line_conf: Number(r.confidence) || 80 };
    (row.student_id ? out : unmatched).push(row);
  }
  return { rows: out, unmatched };
}
