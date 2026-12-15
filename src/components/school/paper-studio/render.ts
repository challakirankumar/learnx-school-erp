// Paper Studio — A4 renderer. One function draws the paper for the on-screen preview AND for print,
// so what the teacher sees is exactly what is printed. Views: question paper, answer key, marking scheme.
export type Item = {
  id: string; type: string; text: string; marks: number; difficulty?: string; bloom?: string; source?: string; chapter?: string; chapterId?: string | null;
  options?: string[]; answer?: string; explanation?: string; correction?: string; marking?: string[]; passage?: string; sub?: any[]; pairs?: { left: string; right: string }[]; key?: { left: string; right: string }[];
  figure?: { kind: string; svg?: string; dataUrl?: string; caption?: string; width?: number; id?: string } | null; alt?: Item | null; needsReview?: boolean; placeholder?: boolean; reused?: boolean; sig?: string; gen?: string;
};
export type Section = { key: string; type: string; title: string; instruction: string; count: number; marks: number; easy?: number; medium?: number; hard?: number; attempt?: number | null; orChoice?: boolean; items: Item[] };
export type PaperSet = { code: string; sections: Section[]; analysis?: any; stats?: any };
export type Paper = any;

export const esc = (s: any) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const br = (s: any) => esc(s).replace(/\n/g, "<br/>");
const L = "abcdefgh";
const ROMAN = ["i", "ii", "iii", "iv", "v", "vi"];

export const PAPER_CSS = `
.ps-a4{--fs:14px;width:794px;min-height:1123px;background:#fff;color:#111;font-family:'Times New Roman',Georgia,serif;font-size:var(--fs);line-height:1.5;padding:46px 54px 54px;box-sizing:border-box;position:relative}
.ps-a4.ps-dys{font-family:Verdana,Tahoma,Arial,sans-serif;letter-spacing:.02em;word-spacing:.12em;line-height:1.85}
.ps-a4 *{box-sizing:border-box}
.ps-hd{text-align:center;border-bottom:2px solid #111;padding-bottom:10px;margin-bottom:10px;position:relative}
.ps-hd .logo{position:absolute;left:0;top:0;height:58px;width:58px;object-fit:contain}
.ps-hd .set{position:absolute;right:0;top:0;border:2px solid #111;border-radius:6px;padding:4px 10px;font:700 13px Arial,sans-serif;letter-spacing:.08em}
.ps-hd .sch{font-size:1.45em;font-weight:700;letter-spacing:.02em;text-transform:uppercase}
.ps-hd .addr{font-size:.82em;color:#333}
.ps-hd .exam{font-size:1.08em;font-weight:700;margin-top:6px;text-transform:uppercase;letter-spacing:.04em}
.ps-hd .sub{font-size:.98em;margin-top:2px}
.ps-meta{display:flex;justify-content:space-between;font-weight:700;font-size:.95em;margin:6px 0}
.ps-boxes{display:flex;gap:18px;margin:8px 0 6px;font-size:.9em}
.ps-boxes span{flex:1;border-bottom:1px solid #111;padding-bottom:2px}
.ps-ins{border:1px solid #999;border-radius:4px;padding:8px 12px;margin:10px 0 14px;font-size:.9em}
.ps-ins b{display:block;margin-bottom:2px;text-transform:uppercase;font-size:.85em;letter-spacing:.06em}
.ps-ins ol{margin:0;padding-left:18px}
.ps-sec{margin:16px 0 6px;display:flex;justify-content:space-between;align-items:baseline;border-bottom:1px solid #111;padding-bottom:3px}
.ps-sec h3{margin:0;font-size:1.02em;text-transform:uppercase;letter-spacing:.05em}
.ps-sec span{font-size:.88em;font-weight:700}
.ps-sins{font-style:italic;font-size:.9em;margin:3px 0 8px;color:#222}
.ps-q{display:grid;grid-template-columns:34px 1fr 44px;gap:4px;padding:5px 4px;border-radius:6px;break-inside:avoid;page-break-inside:avoid}
.ps-q .n{font-weight:700}
.ps-q .m{text-align:right;font-weight:700;font-size:.9em;white-space:nowrap}
.ps-int .ps-q{cursor:pointer;transition:background .15s, box-shadow .15s}
.ps-int .ps-q:hover{background:#F2F5FF}
.ps-q.sel{background:#EAF0FF;box-shadow:inset 3px 0 0 #3048B8}
.ps-q.flag{box-shadow:inset 3px 0 0 #D97706}
.ps-opts{display:grid;grid-template-columns:1fr 1fr;gap:2px 18px;margin-top:3px}
.ps-opts.one{grid-template-columns:1fr}
.ps-opts.pic div{border:1px solid #bbb;border-radius:6px;padding:4px 8px}
.ps-fig{margin:6px 0 4px;text-align:center}
.ps-fig svg,.ps-fig img{max-width:100%;height:auto}
.ps-fig .cap{font-size:.8em;color:#444;font-style:italic}
.ps-or{text-align:center;font-weight:700;margin:4px 0;letter-spacing:.2em}
.ps-match{width:100%;border-collapse:collapse;margin-top:4px}
.ps-match td,.ps-match th{border:1px solid #888;padding:3px 8px;vertical-align:top;font-size:.95em}
.ps-match th{background:#f3f3f3}
.ps-pass{border-left:3px solid #999;padding:4px 10px;margin:4px 0;background:#fafafa;font-size:.95em}
.ps-sub{margin:2px 0 2px 4px}
.ps-lines{margin-top:6px}
.ps-lines div{border-bottom:1px dotted #999;height:24px}
.ps-ans{color:#0B5D1E}
.ps-ans .k{font-weight:700}
.ps-exp{color:#333;font-size:.9em;margin-top:2px}
.ps-end{text-align:center;margin-top:22px;font-weight:700;letter-spacing:.2em;font-size:.9em}
.ps-foot{position:absolute;bottom:18px;left:54px;right:54px;display:flex;justify-content:space-between;font:11px Arial,sans-serif;color:#666}
.ps-review{display:inline-block;font:700 10px Arial,sans-serif;color:#B45309;border:1px solid #F59E0B;border-radius:4px;padding:0 4px;margin-left:6px;vertical-align:middle}
.ps-empty{color:#B45309;font-style:italic}
.ps-tag{font:600 10px Arial,sans-serif;color:#64748B;margin-left:6px}
`;

function figureHtml(f: Item["figure"]) {
  if (!f) return "";
  const w = f.width ? `style="max-width:${Math.max(20, Math.min(100, f.width))}%;margin:0 auto"` : "";
  const body = f.dataUrl ? `<img src="${esc(f.dataUrl)}" alt="${esc(f.caption || "figure")}"/>` : f.svg || "";
  return `<div class="ps-fig"><div ${w}>${body}</div>${f.caption ? `<div class="cap">${esc(f.caption)}</div>` : ""}</div>`;
}
function optionsHtml(it: Item) {
  if (!it.options?.length) return "";
  const long = it.options.some((o) => String(o).length > 34) || it.type === "assertion";
  const pic = it.type === "picture";
  return `<div class="ps-opts ${long ? "one" : ""} ${pic ? "pic" : ""}">${it.options.map((o, i) => `<div>${pic ? "☐ " : `(${L[i]}) `}${br(o)}</div>`).join("")}</div>`;
}
function linesHtml(it: Item, on: boolean) {
  if (!on || ["mcq", "tf", "fill", "match", "assertion", "picture"].includes(it.type)) return "";
  const n = it.type === "long" ? 8 : it.type === "short" || it.type === "numerical" ? 4 : it.type === "case" ? 0 : 2;
  return n ? `<div class="ps-lines">${"<div></div>".repeat(n)}</div>` : "";
}
function bodyHtml(it: Item, opts: { lines: boolean }) {
  if (it.placeholder || !it.text) return `<div class="ps-empty">[Question to be written — click Edit]</div>`;
  let h = "";
  if (it.type === "assertion") {
    const [a, r] = String(it.text).split("\n");
    h += `<div>${br(a)}</div><div>${br(r || "")}</div>`;
  } else if (it.type === "tf") h += `<div>${br(it.text)} <b>(True / False)</b></div>`;
  else h += `<div>${br(it.text)}</div>`;
  if (it.passage) h += `<div class="ps-pass">${br(it.passage)}</div>`;
  h += figureHtml(it.figure);
  if (it.type === "match" && it.pairs) h += `<table class="ps-match"><tr><th>Column A</th><th>Column B</th></tr>${it.pairs.map((p, i) => `<tr><td>${i + 1}. ${br(p.left)}</td><td>(${L[i]}) ${br(p.right)}</td></tr>`).join("")}</table>`;
  h += optionsHtml(it);
  if (it.sub?.length) h += it.sub.map((s: any, i: number) => `<div class="ps-sub">(${ROMAN[i]}) ${br(s.text)} <b>[${s.marks}]</b>${s.options ? `<div class="ps-opts ${s.options.some((o: string) => o.length > 34) ? "one" : ""}">${s.options.map((o: string, j: number) => `<div>(${L[j]}) ${br(o)}</div>`).join("")}</div>` : ""}${s.figure ? figureHtml(s.figure) : ""}</div>`).join("");
  h += linesHtml(it, opts.lines);
  return h;
}
function answerHtml(it: Item, view: "key" | "scheme") {
  if (it.placeholder) return `<div class="ps-empty">No answer yet.</div>`;
  let h = "";
  if (it.type === "match" && it.key) h += `<div class="ps-ans">${it.key.map((k, i) => `${i + 1}. ${esc(k.left)} → <span class="k">${esc(k.right)}</span>`).join("<br/>")}</div>`;
  else if (it.type === "case" && it.sub) h += `<div class="ps-ans">${it.sub.map((s: any, i: number) => `(${ROMAN[i]}) <span class="k">${br(s.answer)}</span>${s.explanation ? ` <span class="ps-exp">— ${br(s.explanation)}</span>` : ""} [${s.marks}]`).join("<br/>")}</div>`;
  else if (it.options?.length) { const i = it.options.findIndex((o) => o === it.answer); h += `<div class="ps-ans"><span class="k">${i >= 0 ? `(${L[i]}) ` : ""}${br(it.answer)}</span></div>`; }
  else h += `<div class="ps-ans"><span class="k">${br(it.answer)}</span></div>`;
  if (it.correction) h += `<div class="ps-exp">Correct statement: ${br(it.correction)}</div>`;
  if (it.explanation) h += `<div class="ps-exp">${view === "scheme" ? "Working: " : ""}${br(it.explanation)}</div>`;
  if (view === "scheme") {
    const pts = it.marking?.length ? it.marking : null;
    if (pts) { const each = Math.round((it.marks / pts.length) * 10) / 10; h += `<div class="ps-exp"><b>Marking:</b> ${pts.map((p) => `${esc(p)} (${each})`).join("; ")}</div>`; }
    else if (!["mcq", "tf", "fill", "assertion", "picture"].includes(it.type)) h += `<div class="ps-exp"><b>Marking:</b> full ${it.marks} mark${it.marks > 1 ? "s" : ""} for a complete, correct answer; part marks for correct steps or points.</div>`;
  }
  if (it.needsReview) h += `<span class="ps-review">TEACHER TO VERIFY</span>`;
  return h;
}

/** Marks a candidate can score: "attempt any n" sections count their n best-marked items. */
export function setTotal(set: PaperSet) {
  return (set?.sections || []).reduce((a, x) => {
    const m = x.items.map((i) => +i.marks || 0).sort((p, q) => q - p);
    return a + (x.attempt && x.attempt < m.length ? m.slice(0, x.attempt) : m).reduce((p, q) => p + q, 0);
  }, 0);
}

export function paperBody(p: Paper, setCode: string, view: "paper" | "key" | "scheme", o: { selectedId?: string; interactive?: boolean } = {}) {
  const set: PaperSet = p.sets?.[setCode] || { code: setCode, sections: [] };
  const s = p.settings || {};
  const multi = Object.keys(p.sets || {}).length > 1;
  const hd = p.header || {};
  const kindLabel = p.kind === "quiz" ? "Quiz" : p.kind === "homework" ? "Homework" : hd.examName || p.title;
  const total = setTotal(set);
  const durTxt = p.duration ? `${Math.floor(p.duration / 60) ? `${Math.floor(p.duration / 60)} hr ` : ""}${p.duration % 60 ? `${p.duration % 60} min` : ""}`.trim() : "";
  let h = `<div class="ps-hd">${hd.logo ? `<img class="logo" src="${esc(hd.logo)}" alt=""/>` : ""}${multi ? `<div class="set">SET ${esc(setCode)}</div>` : ""}
    <div class="sch">${esc(hd.school || "")}</div>${hd.address ? `<div class="addr">${esc(hd.address)}</div>` : ""}
    <div class="exam">${esc(kindLabel)}${view !== "paper" ? ` — ${view === "key" ? "Answer key" : "Marking scheme"}` : ""}</div>
    <div class="sub">${esc(p.grade)} · ${esc(p.subject)}${p.year ? ` · Session ${esc(p.year)}` : ""}${p.kind !== "paper" && hd.examName ? "" : ""}</div></div>
    <div class="ps-meta"><span>${p.kind === "homework" ? `Estimated time: ${esc(p.homework?.estMinutes || p.duration)} min` : `Time: ${esc(durTxt)}`}</span>${p.examDate ? `<span>Date: ${esc(p.examDate)}</span>` : ""}<span>${p.kind === "homework" ? (p.homework?.dueDays ? `Submit within ${esc(p.homework.dueDays)} day(s)` : "") : `Maximum marks: ${total}`}</span></div>`;
  if (view === "paper" && (hd.showNameBox !== false || hd.showRollBox !== false)) h += `<div class="ps-boxes">${hd.showNameBox !== false ? `<span>Name:</span>` : ""}${hd.showRollBox !== false ? `<span>Roll no.:</span><span>Section:</span>` : ""}</div>`;
  if (view === "paper" && p.instructions?.length) h += `<div class="ps-ins"><b>General instructions</b><ol>${p.instructions.map((x: string) => `<li>${esc(x)}</li>`).join("")}</ol></div>`;
  if (view === "paper" && p.kind === "homework" && p.homework?.parentNote) h += `<div class="ps-ins"><b>Note for parents</b>${br(p.homework.parentNote)}</div>`;
  let n = 0;
  for (const sec of set.sections) {
    const secTotal = setTotal({ code: "", sections: [sec] });
    const same = sec.items.every((i) => +i.marks === +sec.items[0]?.marks);
    h += `<div class="ps-sec"><h3>Section ${esc(sec.key)} — ${esc(sec.title)}</h3><span>${sec.attempt ? `Attempt any ${sec.attempt} · ` : ""}${same && sec.items.length ? `${sec.items.length} × ${sec.items[0].marks} = ` : ""}${secTotal} mark${secTotal === 1 ? "" : "s"}</span></div>`;
    if (view === "paper" && sec.instruction) h += `<div class="ps-sins">${esc(sec.instruction)}${sec.attempt ? ` Attempt any ${sec.attempt}.` : ""}</div>`;
    for (const it of sec.items) {
      n++;
      const cls = `ps-q${o.selectedId === it.id ? " sel" : ""}${o.interactive && (it.needsReview || it.placeholder || it.reused) ? " flag" : ""}`;
      const tag = o.interactive && s.showChapter && it.chapter ? `<span class="ps-tag">${esc(it.chapter)}</span>` : "";
      if (view === "paper") {
        h += `<div class="${cls}" data-qid="${esc(it.id)}"><div class="n">${n}.</div><div>${bodyHtml(it, { lines: !!s.answerLines })}${tag}${o.interactive && it.needsReview ? `<span class="ps-review">REVIEW</span>` : ""}${o.interactive && it.reused ? `<span class="ps-review">ALSO IN ANOTHER SET</span>` : ""}`;
        if (it.alt) h += `<div class="ps-or">OR</div>${bodyHtml(it.alt, { lines: !!s.answerLines })}`;
        h += `</div><div class="m">${s.showMarks === false ? "" : `[${it.marks}]`}</div></div>`;
      } else {
        h += `<div class="${cls}" data-qid="${esc(it.id)}"><div class="n">${n}.</div><div><div style="color:#555;font-size:.88em">${esc(String(it.text || "").split("\n")[0].slice(0, 140))}${String(it.text || "").length > 140 ? "…" : ""}</div>${answerHtml(it, view)}${it.alt ? `<div class="ps-or">OR</div>${answerHtml(it.alt, view)}` : ""}</div><div class="m">[${it.marks}]</div></div>`;
      }
    }
  }
  h += `<div class="ps-end">*** END OF ${p.kind === "homework" ? "HOMEWORK" : p.kind === "quiz" ? "QUIZ" : "QUESTION PAPER"} ***</div>`;
  h += `<div class="ps-foot"><span>${esc(p.code || "")}${multi ? ` · Set ${esc(setCode)}` : ""}</span><span>${esc(p.boardName || p.board || "")} · ${esc(p.grade)} · ${esc(p.subject)}</span></div>`;
  return h;
}

export function paperDocument(p: Paper, sets: string[], view: "paper" | "key" | "scheme", o: { fontSize?: number; dyslexia?: boolean } = {}) {
  const pages = sets.map((c) => `<div class="lx-doc-page"><div class="ps-a4${o.dyslexia ? " ps-dys" : ""}" style="--fs:${o.fontSize || p.settings?.fontSize || 14}px">${paperBody(p, c, view)}</div></div>`).join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>${esc(p.title)}</title><style>${PAPER_CSS} .ps-a4{min-height:auto}</style></head><body>${pages}</body></html>`;
}

export function printBundle(p: Paper, sets: string[], views: ("paper" | "key" | "scheme")[], o: { fontSize?: number; dyslexia?: boolean } = {}) {
  const pages: string[] = [];
  for (const v of views) for (const c of sets) pages.push(`<div class="lx-doc-page"><div class="ps-a4${o.dyslexia ? " ps-dys" : ""}" style="--fs:${o.fontSize || p.settings?.fontSize || 14}px;min-height:auto">${paperBody(p, c, v)}</div></div>`);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>${esc(p.title)}</title><style>${PAPER_CSS} .ps-foot{position:static;margin-top:18px}</style></head><body>${pages.join("")}</body></html>`;
}

export function allotmentDocument(p: Paper, rows: any[], school: string) {
  const by = new Map<string, any[]>();
  for (const r of rows) { const k = `${r.grade} – ${r.section}`; if (!by.has(k)) by.set(k, []); by.get(k)!.push(r); }
  const pages = [...by.entries()].map(([k, list]) => `<div class="lx-doc-page"><div class="ps-a4" style="min-height:auto">
    <div class="ps-hd"><div class="sch">${esc(school)}</div><div class="exam">Question paper set allotment</div><div class="sub">${esc(p.title)} · ${esc(p.subject)} · ${esc(k)}</div></div>
    <table class="ps-match"><tr><th>Seat</th><th>Roll no.</th><th>Admission no.</th><th>Student</th><th>Set</th><th>Signature</th></tr>
    ${list.map((r) => `<tr><td>${r.seat_no}</td><td>${esc(r.roll_no ?? "")}</td><td>${esc(r.admission_no ?? "")}</td><td>${esc(r.name)}</td><td style="text-align:center;font-weight:700">${esc(r.set_code)}</td><td style="width:120px"></td></tr>`).join("")}</table>
    <div class="ps-meta" style="margin-top:14px"><span>Invigilator: ____________________</span><span>${["A", "B", "C", "D"].map((c) => { const n = list.filter((x) => x.set_code === c).length; return n ? `Set ${c}: ${n}` : ""; }).filter(Boolean).join(" · ")}</span></div></div></div>`).join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Set allotment</title><style>${PAPER_CSS}</style></head><body>${pages}</body></html>`;
}

/** Plain-text reading of a set for the read-aloud feature. */
export function speakText(p: Paper, setCode: string) {
  const set: PaperSet = p.sets?.[setCode];
  if (!set) return "";
  let n = 0;
  return set.sections.map((s) => `Section ${s.key}. ${s.title}. ${s.instruction || ""} ` + s.items.map((it) => { n++; return `Question ${n}. ${String(it.text || "").replace(/_{2,}/g, " blank ")}. ${it.options ? it.options.map((o, i) => `Option ${L[i]}: ${o}.`).join(" ") : ""} ${it.marks} mark${it.marks > 1 ? "s" : ""}.`; }).join(" ")).join(" ");
}
