// Edition 10 · A real Excel workbook (.xlsx, Office Open XML) from a document spec, with no
// dependencies. Ported from the Developer Kit (engine/src/docs/xlsx.js). Numbers are numbers
// (money in rupees with the ₹ Indian format, percentages as %, dates as Excel dates), totals are
// live SUM formulas, the header row is styled and frozen, filters are on, columns are sized, and
// an "About" sheet records where the numbers came from. The zip is written with STORE so it opens
// in Excel, Google Sheets, Numbers and LibreOffice (validated with openpyxl in the kit tests).

const enc = new TextEncoder();
const x = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");

/* ── ZIP (STORE) ── */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(bytes) { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
export function zip(files) {
  const parts = []; const central = []; let offset = 0;
  const u16 = (a, o, v) => { a[o] = v & 255; a[o + 1] = (v >>> 8) & 255; }; const u32 = (a, o, v) => { a[o] = v & 255; a[o + 1] = (v >>> 8) & 255; a[o + 2] = (v >>> 16) & 255; a[o + 3] = (v >>> 24) & 255; };
  const d = new Date(); const time = ((d.getUTCHours() % 12) << 11) | (d.getUTCMinutes() << 5), date = (((d.getUTCFullYear() - 1980) % 128) << 9) | (((d.getUTCMonth() + 1) % 13) << 5) | (d.getUTCDate() % 32);
  for (const f of files) {
    const name = enc.encode(f.name); const data = typeof f.data === "string" ? enc.encode(f.data) : f.data instanceof Buffer ? new Uint8Array(f.data) : f.data; const crc = crc32(data);
    const h = new Uint8Array(30 + name.length);
    u32(h, 0, 0x04034b50); u16(h, 4, 20); u16(h, 6, 0x0800); u16(h, 8, 0); u16(h, 10, time); u16(h, 12, date); u32(h, 14, crc); u32(h, 18, data.length); u32(h, 22, data.length); u16(h, 26, name.length); u16(h, 28, 0); h.set(name, 30);
    const c = new Uint8Array(46 + name.length);
    u32(c, 0, 0x02014b50); u16(c, 4, 20); u16(c, 6, 20); u16(c, 8, 0x0800); u16(c, 10, 0); u16(c, 12, time); u16(c, 14, date); u32(c, 16, crc); u32(c, 20, data.length); u32(c, 24, data.length); u16(c, 28, name.length); u32(c, 42, offset); c.set(name, 46);
    parts.push(h, data); central.push(c); offset += h.length + data.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0); const end = new Uint8Array(22);
  u32(end, 0, 0x06054b50); u16(end, 8, files.length); u16(end, 10, files.length); u32(end, 12, cdSize); u32(end, 16, offset);
  const all = [...parts, ...central, end]; const out = new Uint8Array(all.reduce((s, a) => s + a.length, 0)); let o = 0; for (const a of all) { out.set(a, o); o += a.length; }
  return Buffer.from(out);
}

/* ── workbook ── */
const col = (n) => { let s = ""; n++; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const serial = (iso) => { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5; };
const S = { title: 1, sub: 2, muted: 3, head: 4, text: 5, money: 6, int: 7, number: 8, pct: 9, date: 10, totLabel: 11, totMoney: 12, totInt: 13, label: 14, headR: 15, totNum: 16, totPct: 17 };
const STYLE = { text: S.text, money: S.money, int: S.int, number: S.number, pct: S.pct, date: S.date };
const TOT = { money: S.totMoney, int: S.totInt, number: S.totNum, pct: S.totPct };

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="[&gt;=10000000]&quot;₹&quot;##\\,##\\,##\\,##0.00;[&gt;=100000]&quot;₹&quot;##\\,##\\,##0.00;&quot;₹&quot;#,##0.00"/><numFmt numFmtId="165" formatCode="dd mmm yyyy"/><numFmt numFmtId="166" formatCode="0.0%"/></numFmts>
<fonts count="6"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="15"/><color rgb="FF0F1E45"/><name val="Calibri"/></font><font><b/><sz val="12"/><color rgb="FF14244A"/><name val="Calibri"/></font><font><sz val="9"/><color rgb="FF5B6B8C"/><name val="Calibri"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F1E45"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2F5FA"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFDCE3EF"/></bottom><diagonal/></border><border><left/><right/><top style="medium"><color rgb="FF0F1E45"/></top><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="18">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="4" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="4" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left"/></xf>
<xf numFmtId="0" fontId="5" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="164" fontId="5" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="3" fontId="5" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="5" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/>
<xf numFmtId="0" fontId="4" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="right" vertical="center" wrapText="1"/></xf>
<xf numFmtId="4" fontId="5" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="166" fontId="5" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

function sheetXml(build) {
  const rows = []; const widths = []; let r = 0; const merges = []; let freeze = null; let filter = null;
  const put = (cells, { height } = {}) => {
    r++; const cs = cells.map((c, i) => {
      if (c == null) return "";
      const ref = col(i) + r; const s = c.s ?? 0;
      const w = c.w ?? String(c.v ?? "").length; widths[i] = Math.max(widths[i] ?? 8, Math.min(60, w + 2));
      if (c.f) return `<c r="${ref}" s="${s}"><f>${x(c.f)}</f>${c.v != null ? `<v>${c.v}</v>` : ""}</c>`;
      if (typeof c.v === "number") return `<c r="${ref}" s="${s}"><v>${c.v}</v></c>`;
      if (c.v == null || c.v === "") return `<c r="${ref}" s="${s}"/>`;
      return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${x(c.v)}</t></is></c>`;
    }).join("");
    rows.push(`<row r="${r}"${height ? ` ht="${height}" customHeight="1"` : ""}>${cs}</row>`); return r;
  };
  const api = { put, row: () => r, merge: (a, b) => merges.push(`${a}:${b}`), freeze: (at) => { freeze ??= at; }, filter: (ref) => { filter ??= ref; }, col };
  build(api);
  const cols = widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${(w ?? 10).toFixed(1)}" customWidth="1"/>`).join("")}</cols>` : "";
  const pane = freeze ? `<sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="${freeze - 1}" topLeftCell="A${freeze}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${freeze}" sqref="A${freeze}"/></sheetView></sheetViews>` : '<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${pane}<sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${rows.join("")}</sheetData>${filter ? `<autoFilter ref="${filter}"/>` : ""}${merges.length ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : ""}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${build.wide ? "landscape" : "portrait"}" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}

const cellOf = (v, type) => {
  if (v == null || v === "") return { v: "", s: STYLE[type] ?? S.text };
  if (type === "money") return { v: Math.round(v) / 100, s: S.money, w: 14 };
  if (type === "pct") return { v: Number(v) / 100, s: S.pct, w: 8 };
  if (type === "date") return /^\d{4}-\d{2}-\d{2}/.test(v) ? { v: serial(v), s: S.date, w: 12 } : { v: String(v), s: S.text };
  if (type === "int" || type === "number") return { v: Number(v), s: STYLE[type], w: String(v).length + 2 };
  return { v: String(v), s: S.text };
};

/** spec → Buffer (.xlsx). */
export function specToXlsx(spec) {
  const wide = (spec.sections ?? []).some((s) => s.type === "table" && s.columns.length > 6);
  const main = Object.assign((api) => {
    api.put([{ v: spec.school?.name ?? "LearnX", s: S.title }], { height: 22 });
    api.put([{ v: spec.title, s: S.sub }], { height: 18 });
    const sub = [spec.subtitle, spec.number ? `No. ${spec.number}` : null, spec.date ? `Date ${spec.date}` : null, spec.status !== "FINAL" ? spec.status : null].filter(Boolean).join("  ·  ");
    if (sub) api.put([{ v: sub, s: S.muted, w: 10 }]);
    for (const [k, v] of spec.meta ?? []) api.put([{ v: k, s: S.label, w: k.length }, { v: String(v), s: S.text, w: Math.min(40, String(v).length) }]);
    for (const k of spec.kpis ?? []) api.put([{ v: k.label, s: S.label, w: Math.min(30, k.label.length) }, { v: k.value, s: S.text, w: 12 }]);
    for (const s of spec.sections ?? []) {
      api.put([]);
      if (s.title) api.put([{ v: s.title, s: S.sub, w: 6 }]);
      if (s.type === "table") {
        const hr = api.put(s.columns.map((c) => ({ v: c.label, s: ["money", "int", "number", "pct"].includes(c.type) ? S.headR : S.head })), { height: 20 });
        api.freeze(hr + 1);
        const first = hr + 1;
        for (const row of s.rows) api.put(s.columns.map((c) => cellOf(row[c.key], c.type)));
        const last = api.row();
        if (s.rows.length) api.filter(`A${hr}:${api.col(s.columns.length - 1)}${last}`);
        if (s.totals && s.rows.length) api.put(s.columns.map((c, i) => (c.key in s.totals ? { f: `SUM(${api.col(i)}${first}:${api.col(i)}${last})`, v: c.type === "money" ? Math.round(s.totals[c.key]) / 100 : c.type === "pct" ? s.totals[c.key] / 100 : s.totals[c.key], s: TOT[c.type] ?? S.totInt } : { v: i === 0 ? "Total" : "", s: S.totLabel })));
        if (!s.rows.length) api.put([{ v: s.empty ?? "No records match these filters.", s: S.muted }]);
      } else if (s.type === "fields") for (const [k, v] of s.items) api.put([{ v: k, s: S.label, w: k.length }, { v: String(v), s: S.text, w: Math.min(50, String(v).length) }]);
      else if (s.type === "amount") { api.put([{ v: "Amount", s: S.label }, { v: Math.round(s.paise) / 100, s: S.totMoney, w: 14 }]); api.put([{ v: "In words", s: S.label }, { v: s.words, s: S.text, w: 30 }]); }
      else if (s.type === "text") for (const p of s.paragraphs) api.put([{ v: p, s: S.text, w: 60 }]);
      else if (s.type === "list") for (const p of s.items) api.put([{ v: "• " + p, s: S.text, w: 60 }]);
      else if (s.type === "columns") for (const c of s.items) { api.put([{ v: c.lang.toUpperCase(), s: S.muted }]); for (const p of c.paragraphs) api.put([{ v: p, s: S.text, w: 60 }]); }
    }
    for (const n of spec.notes ?? []) api.put([{ v: n, s: S.muted, w: 10 }]);
  }, { wide });
  const pv = spec.provenance ?? {};
  const about = (api) => {
    api.put([{ v: "About this file", s: S.title }]);
    for (const [k, v] of [["Document", spec.title], ["Number", spec.number ?? "—"], ["Status", spec.status], ["School", spec.school?.name], ["Run", pv.run_no], ["Command", pv.command], ["Asked", pv.utterance], ["Requested by", pv.requested_by], ["Channel", pv.channel], ["Source", pv.source], ["Data as of", pv.as_of], ["Generated at", pv.generated_at],
      ["Approvals", (pv.approvals ?? []).map((a) => `${a.gate} · ${a.name} · ${a.at}`).join("; ") || "—"], ["Proof", pv.proof ? `${pv.proof.ok ? "intact" : "BROKEN"}${pv.proof.head ? " · head " + pv.proof.head : ""}` : "—"], ["Generated by", "LearnX AI Command Centre"]])
      api.put([{ v: k, s: S.label }, { v: String(v ?? "—"), s: S.text, w: Math.min(70, String(v ?? "").length) }]);
  };
  const sheetName = x(String(spec.kind === "report" ? "Report" : spec.kind === "receipt" ? "Receipt" : spec.kind === "voucher" ? "Voucher" : "Document")).slice(0, 31);
  const files = [
    { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>` },
    { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>` },
    { name: "docProps/core.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${x(spec.title)}</dc:title><dc:creator>LearnX AI Command Centre</dc:creator><dc:description>${x(pv.run_no ?? "")}</dc:description>${pv.generated_at ? `<dcterms:created xsi:type="dcterms:W3CDTF">${x(pv.generated_at)}</dcterms:created>` : ""}</cp:coreProperties>` },
    { name: "docProps/app.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>LearnX AI Command Centre</Application></Properties>` },
    { name: "xl/workbook.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1"/><sheet name="About" sheetId="2" r:id="rId2"/></sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: "xl/styles.xml", data: STYLES },
    { name: "xl/worksheets/sheet1.xml", data: sheetXml(main) },
    { name: "xl/worksheets/sheet2.xml", data: sheetXml(about) },
  ];
  return zip(files);
}
