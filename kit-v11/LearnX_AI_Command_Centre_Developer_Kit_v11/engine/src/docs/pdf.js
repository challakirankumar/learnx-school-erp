// Edition 10 · A real PDF from a document spec, with no dependencies (PDF 1.4, standard Helvetica fonts, A4).
// Letterhead, title block with number/date/status, key facts, KPI boxes, tables with a repeated header row on every
// page, right-aligned numbers, totals, amount in words, signatures, DRAFT/VOID watermark, provenance footer and
// "Page x of y". The standard PDF fonts cannot draw Indic or Arabic script, so those language columns of a circular
// are noted and printed from the HTML view instead (the PDF says so). ₹ is printed as "Rs.".
import { fmt, RIGHT, dateText } from './format.js';
import { verifyCode } from './html.js';

const W = 595.28, H = 841.89, M = 40, CW = W - 2 * M, BOTTOM = 56;
// Helvetica / Helvetica-Bold advance widths (1/1000 em) for ASCII 32–126, from the Adobe AFM files.
const HV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const HB = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
const WIN = { '€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '›': 0x9B, '‹': 0x8B };
const SUB = { '₹': 'Rs. ', '−': '-', '→': '->', '←': '<-', '✓': 'OK', '✕': 'x', '✔': 'OK', '★': '*', '≤': '<=', '≥': '>=', '×': 'x', '₦': 'N', ' ': ' ', ' ': ' ', ' ': ' ' };
const NON_LATIN = /[ऀ-෿؀-ۿ֐-׿฀-࿿぀-鿿]/;

/** String → WinAnsi byte codes (unsupported characters become "?"). */
function win(s) {
  const out = [];
  for (const ch of String(s ?? '')) {
    if (SUB[ch]) { for (const c of SUB[ch]) out.push(c.charCodeAt(0)); continue; }
    const c = ch.codePointAt(0);
    if (c >= 32 && c < 127) out.push(c); else if (WIN[ch]) out.push(WIN[ch]); else if (c >= 160 && c <= 255) out.push(c); else if (c === 10 || c === 9) out.push(32); else out.push(63);
  }
  return out;
}
const width = (codes, size, bold) => codes.reduce((s, c) => s + (c >= 32 && c < 127 ? (bold ? HB : HV)[c - 32] : c === 0x97 || c === 0x85 ? 1000 : c === 0x95 ? 350 : c === 0xB7 ? 278 : c === 0x91 || c === 0x92 ? 222 : 556), 0) * size / 1000;
export const textWidth = (s, size, bold = false) => width(win(s), size, bold);
const pstr = codes => '(' + codes.map(c => c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : c < 32 || c > 126 ? '\\' + c.toString(8).padStart(3, '0') : String.fromCharCode(c)).join('') + ')';
const rgb = hex => { const h = String(hex ?? '#0F1E45').replace('#', ''); return [0, 2, 4].map(i => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(' '); };

function wrap(s, maxW, size, bold) {
  const words = String(s ?? '').split(/\s+/).filter(Boolean); const lines = []; let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (textWidth(t, size, bold) <= maxW) { line = t; continue; }
    if (line) lines.push(line);
    if (textWidth(w, size, bold) > maxW) { let part = ''; for (const ch of w) { if (textWidth(part + ch, size, bold) > maxW) { lines.push(part); part = ''; } part += ch; } line = part; } else line = w;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

class Writer {
  constructor(spec) { this.spec = spec; this.pages = []; this.theme = rgb(spec.school?.theme); this.accent = rgb(spec.school?.accent ?? '#E8833A'); this.newPage(true); }
  get ops() { return this.pages.at(-1); }
  newPage(first = false) {
    this.pages.push([]); this.y = M;
    const sp = this.spec; const wm = sp.status === 'DRAFT' ? 'DRAFT - NOT APPROVED' : sp.status === 'VOID' ? 'VOID' : null;
    if (wm) { const sz = wm.length > 6 ? 54 : 90; const tw = textWidth(wm, sz, true); this.ops.push(`q 0.98 0.86 0.86 rg 0.8660 0.5 -0.5 0.8660 ${(W / 2 - tw * 0.433 + 60).toFixed(2)} ${(H / 2 - tw * 0.25 - 40).toFixed(2)} cm BT /F2 ${sz} Tf 0 0 Td ${pstr(win(wm))} Tj ET Q`); }
    if (first) this.letterhead(); else this.runningHead();
  }
  text(x, y, s, { size = 9, bold = false, color = '0.078 0.141 0.290', align = 'left', w = 0 } = {}) {
    const codes = win(s); const tw = width(codes, size, bold);
    const tx = align === 'right' ? x + w - tw : align === 'center' ? x + (w - tw) / 2 : x;
    this.ops.push(`BT ${color} rg /${bold ? 'F2' : 'F1'} ${size} Tf ${tx.toFixed(2)} ${(H - y).toFixed(2)} Td ${pstr(codes)} Tj ET`);
  }
  rect(x, y, w, h, fill, stroke = null, lw = 0.6) { this.ops.push(`${fill ? fill + ' rg ' : ''}${stroke ? stroke + ' RG ' + lw + ' w ' : ''}${x.toFixed(2)} ${(H - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re ${fill && stroke ? 'B' : fill ? 'f' : 'S'}`); }
  line(x1, y1, x2, y2, color = '0.863 0.890 0.937', lw = 0.6) { this.ops.push(`${color} RG ${lw} w ${x1.toFixed(2)} ${(H - y1).toFixed(2)} m ${x2.toFixed(2)} ${(H - y2).toFixed(2)} l S`); }
  ensure(h) { if (this.y + h > H - BOTTOM) { this.newPage(); return true; } return false; }
  letterhead() {
    const sc = this.spec.school ?? {}; const ini = (sc.name ?? 'LX').split(/\s+/).filter(w => /^[A-Z]/.test(w)).map(w => w[0]).join('').slice(0, 3);
    this.rect(M, M, 40, 40, this.theme); this.text(M, M + 25, ini, { size: 13, bold: true, color: '1 1 1', align: 'center', w: 40 });
    this.text(M + 50, M + 16, sc.name ?? 'LearnX School', { size: 16, bold: true, color: this.theme });
    (sc.lines ?? []).slice(0, 2).forEach((l, i) => this.text(M + 50, M + 28 + i * 9.5, l, { size: 7.2, color: '0.357 0.420 0.549' }));
    this.y = M + 50; this.ops.push(`${this.accent} RG 2.4 w ${M} ${(H - this.y).toFixed(2)} m ${W - M} ${(H - this.y).toFixed(2)} l S`); this.y += 14;
  }
  runningHead() {
    const sp = this.spec; this.text(M, M + 8, sp.school?.name ?? '', { size: 8.5, bold: true, color: this.theme });
    this.text(M, M + 8, `${sp.title}${sp.number ? ' · ' + sp.number : ''} (continued)`, { size: 8, color: '0.357 0.420 0.549', align: 'right', w: CW });
    this.line(M, M + 14, W - M, M + 14); this.y = M + 26;
  }
  titleBlock() {
    const sp = this.spec; const rightW = 170; const lines = wrap(sp.title, CW - rightW - 10, 14, true);
    lines.forEach((l, i) => this.text(M, this.y + 12 + i * 16, l, { size: 14, bold: true, color: this.theme }));
    let ly = this.y + 12 + lines.length * 16;
    if (sp.subtitle) for (const l of wrap(sp.subtitle, CW - rightW - 10, 9)) { this.text(M, ly + 1, l, { size: 9, color: '0.357 0.420 0.549' }); ly += 11.5; }
    let ry = this.y + 8;
    if (sp.number) { this.text(W - M - rightW, ry, 'No.', { size: 7.5, color: '0.357 0.420 0.549', align: 'right', w: rightW }); ry += 12; this.text(W - M - rightW, ry, sp.number, { size: 10, bold: true, align: 'right', w: rightW }); ry += 12; }
    if (sp.date) { this.text(W - M - rightW, ry, `Date: ${dateText(sp.date)}`, { size: 8.5, align: 'right', w: rightW }); ry += 12; }
    const badge = sp.status === 'FINAL' ? (['report', 'list'].includes(sp.kind) ? 'FINAL' : 'APPROVED') : sp.status; const col = sp.status === 'FINAL' ? '0.090 0.533 0.361' : sp.status === 'DRAFT' ? '0.659 0.416 0.047' : '0.788 0.235 0.235';
    const bw = textWidth(badge, 7, true) + 10; this.rect(W - M - bw, ry - 2, bw, 12, null, col, 1); this.text(W - M - bw, ry + 6.6, badge, { size: 7, bold: true, color: col, align: 'center', w: bw }); ry += 14;
    this.y = Math.max(ly, ry) + 8;
  }
  meta(items) {
    if (!items?.length) return;
    const half = (CW - 16) / 2; const rowH = 15; const rows = Math.ceil(items.length / 2);
    this.ensure(rows * rowH + 12);
    this.rect(M, this.y, CW, rows * rowH + 8, '0.961 0.969 0.984', '0.863 0.890 0.937');
    items.forEach(([k, v], i) => {
      const x = M + 8 + (i % 2) * (half + 8); const y = this.y + 4 + Math.floor(i / 2) * rowH;
      this.text(x, y + 10.5, k, { size: 8, color: '0.357 0.420 0.549' });
      const vs = String(v ?? '—'); const kw = textWidth(k, 8) + 8; let t = vs; while (textWidth(t, 8.5, true) > half - kw - 4 && t.length > 3) t = t.slice(0, -2);
      this.text(x + kw, y + 10.5, t === vs ? vs : t + '…', { size: 8.5, bold: true, align: 'right', w: half - kw - 4 });
    });
    this.y += rows * rowH + 18;
  }
  kpis(items) {
    if (!items?.length) return;
    const per = Math.min(4, items.length); const gap = 8; const bw = (CW - gap * (per - 1)) / per;
    for (let i = 0; i < items.length; i += per) {
      this.ensure(44);
      items.slice(i, i + per).forEach((k, j) => {
        const x = M + j * (bw + gap); this.rect(x, this.y, bw, 38, null, '0.863 0.890 0.937');
        this.text(x + 7, this.y + 11, String(k.label).toUpperCase().slice(0, 34), { size: 6.5, color: '0.357 0.420 0.549' });
        let v = String(k.value ?? ''); while (textWidth(v, 12, true) > bw - 14 && v.length > 3) v = v.slice(0, -2);
        this.text(x + 7, this.y + 27, v, { size: 12, bold: true });
        if (k.sub) this.text(x + 7, this.y + 35, String(k.sub).slice(0, 40), { size: 6, color: '0.357 0.420 0.549' });
      });
      this.y += 46;
    }
    this.y += 4;
  }
  heading(t) { if (!t) return; this.ensure(30); this.text(M, this.y + 10, String(t).toUpperCase(), { size: 8.5, bold: true, color: this.theme }); this.y += 16; }
  table(s) {
    this.heading(s.title);
    if (!s.rows.length) { this.ensure(26); this.rect(M, this.y, CW, 22, null, '0.863 0.890 0.937'); this.text(M, this.y + 14, s.empty ?? 'No records match these filters.', { size: 8.5, color: '0.357 0.420 0.549', align: 'center', w: CW }); this.y += 30; return; }
    const fs = s.columns.length > 7 ? 7.2 : 8.2; const pad = 4;
    const show = (r, c) => fmt(r[c.key], c.type, { pdf: true });
    const nat = s.columns.map(c => Math.max(textWidth(c.label.toUpperCase(), fs - 1.2, true), ...s.rows.slice(0, 200).map(r => textWidth(show(r, c), fs)), s.totals && c.key in s.totals ? textWidth(fmt(s.totals[c.key], c.type, { pdf: true }), fs, true) : 0) + pad * 2 + 1);
    let ws = nat.slice(); const total = ws.reduce((a, b) => a + b, 0);
    if (total > CW) { const fixed = s.columns.map((c, i) => RIGHT.has(c.type) || c.type === 'date' ? ws[i] : 0); const fx = fixed.reduce((a, b) => a + b, 0); const flex = ws.map((w, i) => fixed[i] ? 0 : w); const fl = flex.reduce((a, b) => a + b, 0);
      const room = Math.max(CW - fx, s.columns.length * 30); ws = ws.map((w, i) => fixed[i] ? (fx > CW * 0.85 ? w * (CW * 0.85) / fx : w) : Math.max(34, flex[i] * room / (fl || 1))); const sum = ws.reduce((a, b) => a + b, 0); ws = ws.map(w => w * CW / sum); }
    else ws = ws.map(w => w * CW / total);
    const xs = ws.reduce((acc, w, i) => (acc.push(i ? acc[i - 1] + ws[i - 1] : M), acc), []);
    const header = () => {
      const hl = s.columns.map((c, i) => wrap(c.label.toUpperCase(), ws[i] - pad * 2, fs - 1.2, true)); const hh = Math.max(...hl.map(l => l.length)) * (fs) + 8;
      this.rect(M, this.y, CW, hh, this.theme);
      s.columns.forEach((c, i) => hl[i].forEach((l, k) => this.text(xs[i] + pad, this.y + 10 + k * fs, l, { size: fs - 1.2, bold: true, color: '1 1 1', align: RIGHT.has(c.type) ? 'right' : 'left', w: ws[i] - pad * 2 })));
      this.y += hh;
    };
    this.ensure(40); header();
    s.rows.forEach((r, ri) => {
      const cells = s.columns.map((c, i) => RIGHT.has(c.type) || c.type === 'date' ? [show(r, c)] : wrap(show(r, c), ws[i] - pad * 2, fs));
      const rh = Math.max(...cells.map(l => l.length)) * (fs + 2) + 5;
      if (this.ensure(rh + 2)) header();
      if (ri % 2) this.rect(M, this.y, CW, rh, '0.980 0.984 0.992');
      s.columns.forEach((c, i) => cells[i].forEach((l, k) => this.text(xs[i] + pad, this.y + fs + 3 + k * (fs + 2), l, { size: fs, align: RIGHT.has(c.type) ? 'right' : 'left', w: ws[i] - pad * 2, color: (typeof r[c.key] === 'number' && r[c.key] < 0) ? '0.788 0.235 0.235' : undefined })));
      this.line(M, this.y + rh, W - M, this.y + rh); this.y += rh;
    });
    if (s.totals) {
      if (this.ensure(20)) header();
      this.rect(M, this.y, CW, 17, '0.961 0.969 0.984'); this.line(M, this.y, W - M, this.y, this.theme, 1.2);
      s.columns.forEach((c, i) => { const v = c.key in s.totals ? fmt(s.totals[c.key], c.type, { pdf: true }) : i === 0 ? `Total (${s.rows.length})` : ''; if (v) this.text(xs[i] + pad, this.y + 12, v, { size: fs, bold: true, align: RIGHT.has(c.type) && c.key in s.totals ? 'right' : 'left', w: ws[i] - pad * 2 }); });
      this.y += 17;
    }
    this.y += 12;
  }
  fields(s) {
    this.heading(s.title); const lw = Math.min(190, CW * 0.36);
    for (const [k, v] of s.items) {
      const vl = wrap(String(v ?? '—'), CW - lw - 16, 8.8, true); const h = Math.max(1, vl.length) * 11.5 + 6;
      this.ensure(h); this.rect(M, this.y, lw, h, '0.961 0.969 0.984'); this.rect(M, this.y, CW, h, null, '0.863 0.890 0.937', 0.5);
      this.text(M + 7, this.y + 12, k, { size: 8.3, color: '0.357 0.420 0.549' }); vl.forEach((l, i) => this.text(M + lw + 8, this.y + 12 + i * 11.5, l, { size: 8.8, bold: true }));
      this.y += h;
    }
    this.y += 12;
  }
  amount(s) {
    const lines = wrap(s.words, CW - 150, 8.6); const h = Math.max(30, lines.length * 11 + 14); this.ensure(h + 6);
    this.rect(M, this.y, CW, h, null, this.theme, 1.2); lines.forEach((l, i) => this.text(M + 10, this.y + 15 + i * 11, l, { size: 8.6, color: '0.357 0.420 0.549' }));
    this.text(M, this.y + h / 2 + 5, fmt(s.paise, 'money', { pdf: true }), { size: 15, bold: true, align: 'right', w: CW - 10 }); this.y += h + 12;
  }
  paragraphs(ps, title) {
    this.heading(title);
    for (const p of ps) { for (const l of wrap(p, CW, 9.6)) { this.ensure(13); this.text(M, this.y + 10, l, { size: 9.6 }); this.y += 13; } this.y += 5; }
    this.y += 4;
  }
  footer(i, n) {
    const sp = this.spec; const pv = sp.provenance ?? {}; const y = H - 34; const ops = this.pages[i];
    const t = (x, s, o) => { const keep = this.pages; this.pages = [ops]; this.text(x, y + 12, s, o); this.pages = keep; };
    ops.push(`0.863 0.890 0.937 RG 0.6 w ${M} ${(H - y).toFixed(2)} m ${W - M} ${(H - y).toFixed(2)} l S`);
    const code = verifyCode(sp);
    t(M, `Generated by LearnX AI Command Centre${pv.run_no ? ' · ' + pv.run_no : ''}${pv.requested_by ? ' · for ' + pv.requested_by : ''}${code ? ' · verification ' + code : ''}${pv.proof ? (pv.proof.ok ? ' · proof intact' : ' · PROOF BROKEN') : ''}`.slice(0, 150), { size: 6.6, color: '0.357 0.420 0.549' });
    t(M, `Page ${i + 1} of ${n}`, { size: 6.8, bold: true, color: '0.357 0.420 0.549', align: 'right', w: CW });
  }
}

/** spec → Uint8Array (.pdf). */
export function specToPdf(spec) {
  const w = new Writer(spec);
  w.titleBlock(); w.meta(spec.meta); w.kpis(spec.kpis);
  for (const s of spec.sections ?? []) {
    if (s.type === 'table') w.table(s);
    else if (s.type === 'fields') w.fields(s);
    else if (s.type === 'amount') w.amount(s);
    else if (s.type === 'text') w.paragraphs(s.paragraphs, s.title);
    else if (s.type === 'list') w.paragraphs(s.items.map(x => '• ' + x), s.title);
    else if (s.type === 'columns') {
      const latin = s.items.filter(c => !c.paragraphs.some(p => NON_LATIN.test(p))); const other = s.items.filter(c => !latin.includes(c));
      for (const c of latin) w.paragraphs(c.paragraphs, s.items.length > 1 ? c.lang.toUpperCase() : null);
      if (other.length) w.paragraphs([`The ${other.map(c => ({ kn: 'Kannada', hi: 'Hindi', ar: 'Arabic' })[c.lang] ?? c.lang).join(' and ')} version is printed from the HTML print view (Print / Save as PDF), which carries the school's Indic and Arabic fonts.`], null);
    }
  }
  if (spec.notes?.length) { w.y += 2; for (const n of spec.notes) for (const l of wrap(n, CW, 7.8)) { w.ensure(10); w.text(M, w.y + 8, l, { size: 7.8, color: '0.357 0.420 0.549' }); w.y += 10; } w.y += 6; }
  if (spec.signatures?.length) {
    w.ensure(64); w.y += 34; const n = spec.signatures.length; const gap = 22; const sw = (CW - gap * (n - 1)) / n;
    spec.signatures.forEach((s, i) => { const x = M + i * (sw + gap); w.line(x, w.y, x + sw, w.y, '0.078 0.141 0.290', 0.8); if (s.name) w.text(x, w.y - 4, s.name, { size: 8.6, bold: true }); w.text(x, w.y + 10, s.label, { size: 7.8, color: '0.357 0.420 0.549' }); });
    w.y += 18;
  }
  const n = w.pages.length; w.pages.forEach((_, i) => w.footer(i, n));
  // Assemble objects: 1 catalog · 2 pages · 3 F1 · 4 F2 · 5 info · then (page, content) pairs.
  const objs = []; const add = s => objs.push(s);
  const kids = w.pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ');
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`);
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  add(`<< /Title ${pstr(win(spec.title))} /Author ${pstr(win(spec.school?.name ?? 'LearnX'))} /Creator (LearnX AI Command Centre) /Producer (LearnX docs 10.0) /Subject ${pstr(win(spec.provenance?.run_no ?? ''))} >>`);
  w.pages.forEach((ops, i) => {
    const content = ops.join('\n');
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`);
    add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  });
  let out = '%PDF-1.4\n%âãÏÓ\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // Every byte is < 256 (content is ASCII; the binary comment uses Latin-1), so map char codes straight to bytes.
  const bytes = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
  return bytes;
}
