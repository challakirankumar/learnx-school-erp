// Edition 10 · Document spec → HTML. One renderer for the on-screen document preview (embedded in the Canvas) and the
// A4 print view ("Print / Save as PDF"). Letterhead, number and date, key facts, tables with typed alignment and
// totals, amount in words, signatures, a DRAFT / VOID watermark, and the provenance footer on every page.
import { esc, fmt, RIGHT, dateText, stampText } from './format.js';

export const DOC_CSS = `
.lxd{--ink:#14244A;--mut:#5B6B8C;--line:#DCE3EF;--soft:#F5F7FB;--th:var(--theme,#0F1E45);--ac:var(--accent,#E8833A);position:relative;background:#fff;color:var(--ink);font:10.5pt/1.45 Inter,"Noto Sans","Noto Sans Kannada","Noto Sans Devanagari",system-ui,sans-serif;padding:28px 30px 22px;border-radius:6px;overflow:hidden}
.lxd *{box-sizing:border-box}.lxd .lh{display:flex;justify-content:space-between;gap:18px;align-items:flex-end;border-bottom:3px solid var(--ac);padding-bottom:8px}
.lxd .lh .sn{font-weight:800;font-size:17pt;letter-spacing:.01em;color:var(--th);line-height:1.1}.lxd .lh .sl{font-size:7.8pt;color:var(--mut);margin-top:3px}
.lxd .lh .lg{width:44px;height:44px;border-radius:9px;background:var(--th);color:#fff;font:800 14pt system-ui;display:grid;place-items:center;flex:none}
.lxd .tt{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin:14px 0 10px}.lxd h1{font-size:15pt;margin:0;letter-spacing:.04em;color:var(--th)}
.lxd .st{color:var(--mut);margin-top:2px;font-size:9.5pt}.lxd .no{text-align:right;font-size:9pt;color:var(--mut);white-space:nowrap}.lxd .no b{display:block;font:700 11pt "JetBrains Mono",ui-monospace,monospace;color:var(--ink)}
.lxd .badge{display:inline-block;margin-top:4px;font:800 7.5pt system-ui;letter-spacing:.1em;padding:2px 7px;border-radius:3px;border:1.5px solid currentColor}
.lxd .badge.FINAL{color:#17885C}.lxd .badge.DRAFT{color:#A86A0C}.lxd .badge.VOID{color:#C93C3C}
.lxd .meta{display:grid;grid-template-columns:1fr 1fr;gap:0 22px;background:var(--soft);border:1px solid var(--line);border-radius:6px;padding:8px 12px;margin-bottom:12px}
.lxd .meta div{display:flex;justify-content:space-between;gap:10px;padding:3px 0;border-bottom:1px dashed var(--line);font-size:9.3pt}.lxd .meta div:nth-last-child(-n+2){border-bottom:0}.lxd .meta span{color:var(--mut)}.lxd .meta b{text-align:right;font-weight:600}
.lxd .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin-bottom:12px}.lxd .kpi{border:1px solid var(--line);border-radius:6px;padding:7px 10px}.lxd .kpi span{display:block;font-size:7.6pt;color:var(--mut);text-transform:uppercase;letter-spacing:.06em}.lxd .kpi b{font-size:13.5pt;font-variant-numeric:tabular-nums}.lxd .kpi i{display:block;font-style:normal;font-size:8pt;color:var(--mut)}
.lxd h2{font-size:10pt;margin:14px 0 5px;color:var(--th);text-transform:uppercase;letter-spacing:.06em}
.lxd table{width:100%;border-collapse:collapse;font-size:9.2pt;font-variant-numeric:tabular-nums}.lxd thead{display:table-header-group}.lxd tr{break-inside:avoid}
.lxd th{background:var(--th);color:#fff;font-weight:600;font-size:8pt;letter-spacing:.04em;text-transform:uppercase;padding:6px 8px;text-align:left}.lxd td{padding:5px 8px;border-bottom:1px solid var(--line);vertical-align:top}
.lxd tbody tr:nth-child(even) td{background:#FAFBFD}.lxd .r{text-align:right;white-space:nowrap}.lxd tfoot td{font-weight:700;border-top:2px solid var(--th);border-bottom:0;background:var(--soft)}
.lxd .neg{color:#C93C3C}.lxd .fl{display:grid;grid-template-columns:minmax(140px,34%) 1fr;border:1px solid var(--line);border-radius:6px;overflow:hidden}.lxd .fl span{padding:5px 10px;background:var(--soft);color:var(--mut);border-bottom:1px solid var(--line)}.lxd .fl b{padding:5px 10px;font-weight:600;border-bottom:1px solid var(--line)}
.lxd .amt{display:flex;justify-content:space-between;align-items:center;gap:14px;border:1.5px solid var(--th);border-radius:6px;padding:9px 12px;margin-top:10px}.lxd .amt i{font-style:normal;font-size:9pt;color:var(--mut)}.lxd .amt b{font-size:15pt}
.lxd .cols{display:grid;gap:18px}.lxd .cols.c2{grid-template-columns:1fr 1fr}.lxd .cols.c3{grid-template-columns:1fr 1fr 1fr}.lxd .cols .lang{font:700 7.2pt ui-monospace,monospace;color:var(--mut);letter-spacing:.08em}.lxd .cols p,.lxd .tx p{margin:0 0 7px}
.lxd ul.li{margin:0;padding-left:18px}.lxd .notes{margin-top:12px;font-size:8.6pt;color:var(--mut)}.lxd .notes p{margin:2px 0}
.lxd .sig{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:22px;margin-top:30px}.lxd .sig div{border-top:1px solid var(--ink);padding-top:4px;font-size:8.4pt;color:var(--mut)}.lxd .sig b{display:block;color:var(--ink);font-size:9pt}
.lxd .ft{margin-top:18px;padding-top:6px;border-top:1px solid var(--line);font-size:7.4pt;color:var(--mut);display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}
.lxd .wm{position:absolute;top:38%;left:-10%;right:-10%;text-align:center;font:800 52pt system-ui;letter-spacing:.06em;transform:rotate(-24deg);pointer-events:none;color:rgba(201,60,60,.09)}
.lxd .empty{padding:18px;text-align:center;color:var(--mut);border:1px dashed var(--line);border-radius:6px}
@media (max-width:560px){.lxd{padding:16px 12px;font-size:10pt}.lxd .lh .sn{font-size:14pt}.lxd .lh .sl{display:none}.lxd .kpis{grid-template-columns:1fr 1fr}.lxd .meta{grid-template-columns:1fr}.lxd .meta div:nth-last-child(2){border-bottom:1px dashed var(--line)}.lxd .cols.c2,.lxd .cols.c3{grid-template-columns:1fr}.lxd .tt{flex-direction:column}.lxd .no{text-align:left}.lxd .tw{overflow-x:auto}}`;

const cell = (v, type) => { const s = fmt(v, type); return `<td class="${RIGHT.has(type) ? 'r' : ''}${(type === 'money' || type === 'int' || type === 'number') && v < 0 ? ' neg' : ''}">${esc(s)}</td>`; };
function section(s, { maxRows = Infinity } = {}) {
  const head = s.title ? `<h2>${esc(s.title)}</h2>` : '';
  if (s.type === 'table') {
    if (!s.rows.length) return `${head}<div class="empty">${esc(s.empty ?? 'No records match these filters.')}</div>`;
    const rows = s.rows.slice(0, maxRows);
    const tot = s.totals ? `<tfoot><tr>${s.columns.map((c, i) => c.key in s.totals ? cell(s.totals[c.key], c.type) : i === 0 ? `<td>Total${s.rows.length > 1 ? ` (${s.rows.length})` : ''}</td>` : '<td></td>').join('')}</tr></tfoot>` : '';
    return `${head}<div class="tw"><table><thead><tr>${s.columns.map(c => `<th class="${RIGHT.has(c.type) ? 'r' : ''}">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${s.columns.map(c => cell(r[c.key], c.type)).join('')}</tr>`).join('')}</tbody>${tot}</table></div>${s.rows.length > rows.length ? `<div class="notes"><p>Showing ${rows.length} of ${s.rows.length} rows · the PDF and Excel files have all of them.</p></div>` : ''}`;
  }
  if (s.type === 'fields') return `${head}<div class="fl">${s.items.map(([k, v]) => `<span>${esc(k)}</span><b>${esc(v)}</b>`).join('')}</div>`;
  if (s.type === 'amount') return `<div class="amt"><i>${esc(s.words)}</i><b>${esc(fmt(s.paise, 'money'))}</b></div>`;
  if (s.type === 'text') return `${head}<div class="tx">${s.paragraphs.map(p => `<p>${esc(p)}</p>`).join('')}</div>`;
  if (s.type === 'list') return `${head}<ul class="li">${s.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`;
  if (s.type === 'columns') { const n = s.items.length; return `${head}<div class="cols ${n > 1 ? 'c' + Math.min(n, 3) : ''}">${s.items.map(c => `<div ${c.lang === 'ar' ? 'dir="rtl"' : ''}>${n > 1 ? `<div class="lang">${esc(LANG[c.lang] ?? c.lang)}</div>` : ''}${c.paragraphs.map(p => `<p>${esc(p)}</p>`).join('')}</div>`).join('')}</div>`; }
  return '';
}
const LANG = { en: 'ENGLISH', kn: 'ಕನ್ನಡ · KANNADA', hi: 'हिन्दी · HINDI', ar: 'العربية · ARABIC', yo: 'YORÙBÁ' };
export const verifyCode = spec => String(spec.provenance?.proof?.head ?? '').slice(0, 12).toUpperCase().match(/.{4}/g)?.join('-') ?? '';

/** The document itself (embeddable). */
export function docBody(spec, { maxRows = Infinity } = {}) {
  const sc = spec.school ?? {}; const pv = spec.provenance ?? {};
  const initials = (sc.name ?? 'LX').split(/\s+/).filter(w => /^[A-Z]/.test(w)).map(w => w[0]).join('').slice(0, 3);
  const wm = spec.status === 'DRAFT' ? 'DRAFT · NOT APPROVED' : spec.status === 'VOID' ? 'VOID' : '';
  const code = verifyCode(spec);
  return `<article class="lxd" style="--theme:${esc(sc.theme ?? '#0F1E45')};--accent:${esc(sc.accent ?? '#E8833A')}">${wm ? `<div class="wm">${wm}</div>` : ''}
<header class="lh"><div style="display:flex;gap:12px;align-items:center"><div class="lg">${sc.logo ? `<img src="${esc(sc.logo)}" alt="" style="width:100%;height:100%;object-fit:contain;border-radius:9px;background:#fff">` : esc(initials)}</div><div><div class="sn">${esc(sc.name ?? 'LearnX School')}</div>${(sc.lines ?? []).map(l => `<div class="sl">${esc(l)}</div>`).join('')}</div></div></header>
<div class="tt"><div><h1>${esc(spec.title)}</h1>${spec.subtitle ? `<div class="st">${esc(spec.subtitle)}</div>` : ''}</div><div class="no">${spec.number ? `No.<b>${esc(spec.number)}</b>` : ''}${spec.date ? `Date: ${esc(dateText(spec.date))}<br>` : ''}<span class="badge ${esc(spec.status)}">${esc(spec.status === 'FINAL' ? (spec.kind === 'report' || spec.kind === 'list' ? 'FINAL' : 'APPROVED') : spec.status)}</span></div></div>
${spec.meta?.length ? `<div class="meta">${spec.meta.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>` : ''}
${spec.kpis?.length ? `<div class="kpis">${spec.kpis.map(k => `<div class="kpi"><span>${esc(k.label)}</span><b>${esc(k.value)}</b>${k.sub ? `<i>${esc(k.sub)}</i>` : ''}</div>`).join('')}</div>` : ''}
${(spec.sections ?? []).map(s => section(s, { maxRows })).join('\n')}
${spec.notes?.length ? `<div class="notes">${spec.notes.map(n => `<p>${esc(n)}</p>`).join('')}</div>` : ''}
${spec.signatures?.length ? `<div class="sig">${spec.signatures.map(s => `<div><b>${esc(s.name || ' ')}</b>${esc(s.label)}</div>`).join('')}</div>` : ''}
<footer class="ft"><span>Generated by LearnX AI Command Centre${pv.run_no ? ` · ${esc(pv.run_no)}` : ''}${pv.requested_by ? ` · for ${esc(pv.requested_by)}` : ''}${pv.source ? ` · source: ${esc(pv.source)}` : ''}${pv.as_of ? ` · as of ${esc(stampText(pv.as_of, sc.tz))}` : ''}</span><span>${code ? `Verification ${esc(code)} · ` : ''}${pv.proof ? (pv.proof.ok ? 'proof intact' : 'PROOF BROKEN') : ''}</span></footer></article>`;
}

/** A complete A4 page for printing or "Save as PDF". */
export function docHtml(spec) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(spec.filename ?? spec.title)}</title><style>
@page{size:A4;margin:12mm}html,body{margin:0;background:#EEF1F6}body{padding:18px}.lxd{max-width:800px;margin:0 auto;box-shadow:0 2px 14px rgba(20,36,74,.1)}
@media print{html,body{background:#fff;padding:0}.lxd{box-shadow:none;max-width:none;padding:0;border-radius:0}.np{display:none}}
.np{max-width:800px;margin:0 auto 10px;display:flex;justify-content:flex-end;gap:8px}.np button{font:600 13px system-ui;padding:7px 14px;border-radius:8px;border:1px solid #CBD3E1;background:#fff;cursor:pointer}.np button.p{background:#2F57E4;color:#fff;border-color:#2F57E4}
${DOC_CSS}</style></head><body><div class="np"><button class="p" onclick="print()">Print / Save as PDF</button></div>${docBody(spec)}</body></html>`;
}
