// Results workspace · report-card PDF (A4, PDF 1.4, Helvetica, no dependencies).
// One page per learner: school header, learner box, academic performance table, summary,
// skills and attendance, comments, signatures (JPEG images when the school uploaded them),
// grading key and a verification code. Class PDFs put every card in one file; "print-ready
// duplex" adds a blank back page so each card starts on a fresh sheet.
import { textWidth, pdfWin, pdfStr } from "./cc-docs-pdf.js";

const W = 595.28, H = 841.89, M = 30, CW = W - 2 * M;
const NAVY0 = "#14245A", INK = "#0F1E45", MUTED = "#5B6B8C", LINE = "#C9D2E3", SOFT = "#EEF2FA";
const rgb = (hex) => { const h = String(hex).replace("#", ""); return [0, 2, 4].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(" "); };
const n2 = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? "—" : Number(v).toFixed(1));

function jpegSize(buf) {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}

export class Pdf {
  constructor() { this.pages = []; this.images = []; this.ops = null; }
  page() { this.ops = []; this.pages.push(this.ops); }
  text(x, y, s, { size = 8.5, bold = false, color = INK, align = "left", w = 0 } = {}) {
    let str = String(s ?? "");
    if (w && textWidth(str, size, bold) > w) { while (str.length > 1 && textWidth(str + "…", size, bold) > w) str = str.slice(0, -1); str += "…"; }
    let X = x;
    if (align !== "left" && w) { const tw = textWidth(str, size, bold); X = align === "right" ? x + w - tw : x + (w - tw) / 2; }
    this.ops.push(`BT ${rgb(color)} rg /${bold ? "F2" : "F1"} ${size} Tf ${X.toFixed(2)} ${(H - y).toFixed(2)} Td ${pdfStr(pdfWin(str))} Tj ET`);
  }
  rect(x, y, w, h, { fill = null, stroke = LINE, lw = 0.6 } = {}) {
    const p = `${x.toFixed(2)} ${(H - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re`;
    if (fill && stroke) this.ops.push(`${rgb(fill)} rg ${rgb(stroke)} RG ${lw} w ${p} B`);
    else if (fill) this.ops.push(`${rgb(fill)} rg ${p} f`);
    else this.ops.push(`${rgb(stroke)} RG ${lw} w ${p} S`);
  }
  line(x1, y1, x2, y2, { color = LINE, lw = 0.6, dash = false } = {}) {
    this.ops.push(`${dash ? "[1.5 1.5] 0 d " : ""}${rgb(color)} RG ${lw} w ${x1.toFixed(2)} ${(H - y1).toFixed(2)} m ${x2.toFixed(2)} ${(H - y2).toFixed(2)} l S${dash ? " [] 0 d" : ""}`);
  }
  addJpeg(dataUrl) {
    try {
      const m = /^data:image\/jpe?g;base64,(.+)$/i.exec(String(dataUrl || ""));
      if (!m) return null;
      const buf = Buffer.from(m[1], "base64"); const sz = jpegSize(buf);
      if (!sz) return null;
      const id = `Im${this.images.length + 1}`; this.images.push({ id, buf, ...sz });
      return { id, ...sz };
    } catch { return null; }
  }
  image(img, x, y, w, h) {
    const r = Math.min(w / img.w, h / img.h); const dw = img.w * r, dh = img.h * r;
    this.ops.push(`q ${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${(x + (w - dw) / 2).toFixed(2)} ${(H - y - h + (h - dh) / 2).toFixed(2)} cm /${img.id} Do Q`);
  }
  wrap(s, w, size, bold = false) {
    const out = []; let line = "";
    for (const word of String(s ?? "").split(/\s+/).filter(Boolean)) {
      const t = line ? line + " " + word : word;
      if (textWidth(t, size, bold) > w && line) { out.push(line); line = word; } else line = t;
    }
    if (line) out.push(line);
    return out;
  }
  bytes() {
    const objs = []; const add = (s) => { objs.push(s); return objs.length; };
    const catalog = add(null), pagesId = add(null);
    const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    const f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    const imgIds = {};
    for (const im of this.images) imgIds[im.id] = add({ head: `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.buf.length} >>`, data: im.buf });
    const xo = Object.entries(imgIds).map(([k, v]) => `/${k} ${v} 0 R`).join(" ");
    const kids = [];
    for (const ops of this.pages) {
      const body = Buffer.from(ops.join("\n"), "latin1");
      const c = add({ head: `<< /Length ${body.length} >>`, data: body });
      kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >>${xo ? ` /XObject << ${xo} >>` : ""} >> /Contents ${c} 0 R >>`));
    }
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
    const chunks = [Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n", "latin1")]; let off = chunks[0].length; const xref = [];
    objs.forEach((o, i) => {
      xref.push(off);
      const b = typeof o === "string" ? Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, "latin1")
        : Buffer.concat([Buffer.from(`${i + 1} 0 obj\n${o.head}\nstream\n`, "latin1"), o.data, Buffer.from("\nendstream\nendobj\n", "latin1")]);
      chunks.push(b); off += b.length;
    });
    const x = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${xref.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${off}\n%%EOF`;
    chunks.push(Buffer.from(x, "latin1"));
    return Buffer.concat(chunks);
  }
}

const initials = (name) => String(name || "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

/** Draw one learner's card on a new page. `c` is a card model from the results engine. */
export function drawCard(pdf, c, sigImages = {}) {
  pdf.page();
  const NAVY = c.style?.accent || NAVY0;
  pdf.rect(0, 0, W, 6, { fill: NAVY, stroke: null });
  let y = M;
  // header
  pdf.rect(M, y, 46, 46, { fill: SOFT, stroke: LINE });
  pdf.text(M, y + 28, initials(c.school.name), { size: 15, bold: true, color: NAVY, align: "center", w: 46 });
  pdf.text(M + 54, y + 16, c.school.name.toUpperCase(), { size: 14.5, bold: true, color: NAVY, w: CW - 108, align: "center" });
  if (c.school.motto) pdf.text(M + 54, y + 27, c.school.motto, { size: 7.4, color: MUTED, w: CW - 108, align: "center" });
  pdf.text(M + 54, y + (c.school.motto ? 37 : 29), c.school.address || "", { size: 7.4, color: MUTED, w: CW - 108, align: "center" });
  pdf.text(M + 54, y + 52, c.title, { size: 11.5, bold: true, color: INK, w: CW - 108, align: "center" });
  y += 62;
  // learner box
  const bh = 50;
  pdf.rect(M, y, CW, bh, { stroke: LINE });
  const L = [["Name", c.student.name], ["Class", c.student.class], [c.labels.term, c.term.name]];
  const R = [["Admission no.", c.student.admission_no], ["Session", c.term.session], ["Class teacher", c.student.class_teacher || "—"]];
  L.forEach(([k, v], i) => { pdf.text(M + 8, y + 13 + i * 13, k + ":", { size: 7.6, bold: true, color: MUTED }); pdf.text(M + 60, y + 13 + i * 13, v, { size: 8.2, w: 190 }); });
  R.forEach(([k, v], i) => { pdf.text(M + 262, y + 13 + i * 13, k + ":", { size: 7.6, bold: true, color: MUTED }); pdf.text(M + 330, y + 13 + i * 13, v, { size: 8.2, w: 130 }); });
  pdf.rect(M + CW - 48, y + 6, 40, 38, { stroke: INK, lw: 0.8 });
  pdf.text(M + CW - 48, y + 30, initials(c.student.name), { size: 13, bold: true, color: INK, align: "center", w: 40 });
  y += bh + 8;
  const bar = (t) => { pdf.rect(M, y, CW, 13, { fill: NAVY, stroke: null }); pdf.text(M + 6, y + 9.4, t, { size: 7.8, bold: true, color: "#FFFFFF" }); y += 13; };
  // academic table
  bar("Academic performance");
  const comps = c.components;
  const prev = c.prevTerms || [];
  const fixed = [...comps.map((k) => ({ h: `${k.label} (${k.max})`, w: 38 })), { h: "Total", w: 32 }, { h: "Grade", w: 30 }, { h: "Pos.", w: 26 },
    ...prev.map((p) => ({ h: p, w: 34 })), ...(prev.length ? [{ h: "Cum. avg", w: 36 }] : []),
    { h: "Class avg", w: 36 }, { h: "Highest", w: 32 }, { h: "Lowest", w: 32 }];
  const fixedW = fixed.reduce((a, x) => a + x.w, 0);
  const rem = CW - fixedW; const subjW = Math.max(90, rem * 0.58), remarkW = rem - subjW;
  const cols = [{ h: "Subject", w: subjW, left: true }, ...fixed, { h: "Remark", w: remarkW, left: true }];
  const rowH = 13;
  let x = M;
  pdf.rect(M, y, CW, rowH + 2, { fill: SOFT, stroke: LINE });
  for (const col of cols) { pdf.text(x + 3, y + 10, col.h, { size: 6.4, bold: true, color: INK, w: col.w - 6, align: col.left ? "left" : "center" }); x += col.w; }
  y += rowH + 2;
  for (const s of c.subjects) {
    x = M;
    pdf.rect(M, y, CW, rowH, { stroke: LINE });
    const vals = [s.name, ...comps.map((k) => s.cells[k.key] ?? "—"), n2(s.total), s.grade || "—", s.position || "—",
      ...prev.map((p) => n2(s.prev?.[p])), ...(prev.length ? [n2(s.cum)] : []), n2(s.class_avg), n2(s.highest), n2(s.lowest), s.remark || ""];
    vals.forEach((v, i) => { const col = cols[i]; pdf.text(x + 3, y + 9.3, v, { size: 7.4, bold: i === 0 || col.h === "Grade", w: col.w - 6, align: col.left ? "left" : "center" }); x += col.w; });
    y += rowH;
  }
  x = M; for (const col of cols.slice(0, -1)) { x += col.w; pdf.line(x, y - rowH * c.subjects.length - rowH - 2, x, y, { color: LINE, lw: 0.4 }); }
  y += 8;
  // summary
  bar("Summary");
  const sum = [["Total", n2(c.summary.total)], ["Average", n2(c.summary.average)], ["Grade", c.summary.grade || "—"], ["Position", c.summary.position || "—"], ["Class size", String(c.summary.class_size ?? "—")], ["Class average", n2(c.summary.class_average)]];
  const sw = CW / sum.length;
  sum.forEach(([k, v], i) => { pdf.rect(M + i * sw, y, sw, 26, { stroke: LINE }); pdf.text(M + i * sw, y + 9, k, { size: 6.6, color: MUTED, w: sw, align: "center" }); pdf.text(M + i * sw, y + 21, v, { size: 9.5, bold: true, w: sw, align: "center" }); });
  y += 34;
  // skills + attendance
  const half = (CW - 10) / 2; const y0 = y;
  pdf.rect(M, y, half, 13, { fill: NAVY, stroke: null }); pdf.text(M + 6, y + 9.4, c.labels.traits, { size: 7.8, bold: true, color: "#FFFFFF" });
  let ly = y + 13;
  const rating = c.style?.rating || [];
  if (c.style?.country && c.style.country !== "IN" && rating.length >= 3 && rating.length <= 5) {
    // rating grid: one column per level, a tick under the learner's level (Nigeria / Ghana / Kenya style)
    const nameW = half * 0.42, cw = (half - nameW) / rating.length;
    pdf.rect(M, ly, half, 12, { fill: SOFT, stroke: LINE });
    rating.forEach((r, i) => pdf.text(M + nameW + i * cw, ly + 8.4, rating.length === 5 ? String(5 - i) : r.length > 4 ? r.slice(0, 4) : r, { size: 6.4, bold: true, w: cw, align: "center" }));
    ly += 12;
    for (const t of c.traits) {
      pdf.rect(M, ly, half, 12, { stroke: LINE }); pdf.text(M + 5, ly + 8.6, t.name, { size: 7.2, w: nameW - 6 });
      const k = rating.indexOf(t.value);
      rating.forEach((_, i) => { pdf.line(M + nameW + i * cw, ly, M + nameW + i * cw, ly + 12, { color: LINE, lw: 0.4 }); if (i === k) pdf.text(M + nameW + i * cw, ly + 9, "X", { size: 7.6, bold: true, color: NAVY, w: cw, align: "center" }); });
      ly += 12;
    }
    if (rating.length === 5) { pdf.text(M + 3, ly + 8, rating.map((r, i) => `${5 - i} ${r}`).join(" · "), { size: 6, color: MUTED, w: half - 6 }); ly += 11; }
  } else {
    for (const t of c.traits) { pdf.rect(M, ly, half, 12, { stroke: LINE }); pdf.text(M + 5, ly + 8.6, t.name, { size: 7.4, w: half * 0.6 }); pdf.text(M + half * 0.6, ly + 8.6, t.value || "—", { size: 7.4, bold: true, w: half * 0.4 - 6, align: "right" }); ly += 12; }
  }
  const rx = M + half + 10;
  pdf.rect(rx, y, half, 13, { fill: NAVY, stroke: null }); pdf.text(rx + 6, y + 9.4, "Attendance", { size: 7.8, bold: true, color: "#FFFFFF" });
  let ry = y + 13;
  for (const [k, v] of [["Times school opened", c.attendance.opened], ["Times present", c.attendance.present], ["Times absent", c.attendance.absent]]) {
    pdf.rect(rx, ry, half, 12, { stroke: LINE }); pdf.text(rx + 5, ry + 8.6, k, { size: 7.4 }); pdf.text(rx + half * 0.6, ry + 8.6, v == null || v === "" ? "—" : String(v), { size: 7.4, bold: true, w: half * 0.4 - 6, align: "right" }); ry += 12;
  }
  ry += 6;
  pdf.rect(rx, ry, half, 13, { fill: SOFT, stroke: LINE }); pdf.text(rx + 5, ry + 9.2, "Grading system", { size: 7.4, bold: true }); ry += 13;
  const sc = c.scale; const twoCol = sc.length > 6; const per = twoCol ? Math.ceil(sc.length / 2) : sc.length; const colW = twoCol ? half / 2 : half;
  sc.forEach((b, i) => {
    const cx = rx + (i >= per ? colW : 0), cy = ry + (i % per) * 10;
    const next = i > 0 ? sc[i - 1].min - 1 : 100;
    pdf.text(cx + 4, cy + 7.6, b.g, { size: 6.6, bold: true, w: 24 });
    pdf.text(cx + 26, cy + 7.6, `${b.min}–${next}`, { size: 6.4, color: MUTED, w: 34 });
    pdf.text(cx + 58, cy + 7.6, b.r || "", { size: 6.4, color: MUTED, w: colW - 62 });
  });
  pdf.rect(rx, ry, half, per * 10 + 3, { stroke: LINE });
  ry += per * 10 + 3;
  y = Math.max(ly, ry) + 8;
  // comments
  const comment = (label, text) => {
    const lines = pdf.wrap(text || "—", CW - 120, 7.6).slice(0, 3);
    const h = Math.max(16, lines.length * 10 + 6);
    pdf.rect(M, y, CW, h, { stroke: LINE });
    pdf.text(M + 5, y + 10.5, label, { size: 7.2, bold: true, color: MUTED, w: 110 });
    lines.forEach((l, i) => pdf.text(M + 118, y + 10.5 + i * 10, l, { size: 7.6 }));
    y += h;
  };
  comment(c.labels.ct_comment, c.comments.class_teacher);
  comment(c.labels.pr_comment, c.comments.principal);
  if (c.decision) comment("Promotion decision", c.decision);
  comment("Next term begins", c.term.next_begins || "—");
  if (c.term.fees_notice) comment("Fees notice", c.term.fees_notice);
  y += 10;
  // signatures
  const sigs = c.signatures;
  const sgw = (CW - 30) / Math.max(1, sigs.length);
  sigs.forEach((s, i) => {
    const sx = M + i * (sgw + 30 / Math.max(1, sigs.length - 1 || 1));
    const img = s.image ? sigImages[s.image] : null;
    if (img) pdf.image(img, sx + sgw / 2 - 50, y, 100, 30);
    pdf.line(sx, y + 34, sx + sgw, y + 34, { color: INK, lw: 0.7 });
    pdf.text(sx, y + 44, s.name || "", { size: 7.8, bold: true, w: sgw, align: "center" });
    pdf.text(sx, y + 53, s.title, { size: 7, color: MUTED, w: sgw, align: "center" });
  });
  // footer
  pdf.line(M, H - 34, W - M, H - 34, { color: LINE, lw: 0.5 });
  pdf.text(M, H - 24, `Verification code ${c.code} · ${c.school.name} · generated ${c.generated}`, { size: 6.4, color: MUTED, w: CW * 0.75 });
  pdf.text(M, H - 24, c.status, { size: 6.6, bold: true, color: MUTED, w: CW, align: "right" });
}

export function cardsPdf(cards, { duplex = false, signatures = {} } = {}) {
  const pdf = new Pdf(); const imgs = {};
  for (const [k, v] of Object.entries(signatures)) { const im = v ? pdf.addJpeg(v) : null; if (im) imgs[k] = im; }
  for (const c of cards) { drawCard(pdf, c, imgs); if (duplex) pdf.page(); }
  if (!pdf.pages.length) { pdf.page(); pdf.text(M, 80, "No report cards to print.", { size: 12, bold: true }); }
  return pdf.bytes();
}
