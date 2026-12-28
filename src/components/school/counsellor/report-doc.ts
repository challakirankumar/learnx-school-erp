// The printable counselling report and the "take it with you" career portfolio.
// Written so a parent, a school counsellor, a psychologist or a doctor can read it cold: cover,
// profile, executive summary, how to read it, one section per dimension with charts, the evidence
// from school, the recommendation and its reasons, careers, courses and exams, an action plan,
// wellbeing and support, sign-off, glossary and method. Opens in a print window (Save as PDF).
import { api } from "@/lib/school/api";

const SCHOOL = "Silver Oak High School";
const esc = (s: any) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
const fmtDate = (d: any) => (d ? new Date(String(d).replace(" ", "T")).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "—");
const RIASEC: Record<string, { name: string; nick: string; color: string; blurb: string; work: string }> = {
  R: { name: "Realistic", nick: "The Doer", color: "#E07B39", blurb: "Practical, hands-on and active; enjoys tools, machines, building and the outdoors.", work: "Engineering, technology trades, aviation, agriculture, defence, sports" },
  I: { name: "Investigative", nick: "The Thinker", color: "#3B6FD8", blurb: "Curious and analytical; enjoys ideas, puzzles, science and understanding how things work.", work: "Science, medicine, research, data and AI, software" },
  A: { name: "Artistic", nick: "The Creator", color: "#B04FC7", blurb: "Imaginative and expressive; enjoys design, art, music, writing and original ideas.", work: "Design, architecture, media, performing arts, writing" },
  S: { name: "Social", nick: "The Helper", color: "#1F9D74", blurb: "Caring and cooperative; enjoys helping, teaching, guiding and working with people.", work: "Teaching, healthcare, psychology, social work, HR" },
  E: { name: "Enterprising", nick: "The Persuader", color: "#D94B5E", blurb: "Confident and ambitious; enjoys leading, persuading, selling and starting things.", work: "Business, management, law, marketing, entrepreneurship, public life" },
  C: { name: "Conventional", nick: "The Organizer", color: "#5B6B8C", blurb: "Organised and precise; enjoys order, numbers, records and clear ways of working.", work: "Accounting, finance, banking, administration, analytics" },
};
const ORDER = ["R", "I", "A", "S", "E", "C"];
const APT: Record<string, string> = { num: "Numerical", verb: "Verbal", logic: "Logical", space: "Spatial", mech: "Mechanical" };
const APT_MEAN: Record<string, string> = { num: "working with numbers, percentages and data", verb: "understanding words, meaning and language", logic: "reasoning, patterns and drawing conclusions", space: "picturing shapes, directions and objects in the mind", mech: "understanding forces, machines and how things move" };
const VAL: Record<string, string> = { help: "Helping people and society", create: "Creativity and self-expression", money: "High income", secure: "Stability and security", lead: "Leading and deciding", freedom: "Independence", discover: "Learning and discovery", adventure: "Variety and adventure" };
const SUBJ: Record<string, string> = { maths: "Mathematics", physci: "Physics & Chemistry", bio: "Biology", comp: "Computers & coding", lang: "English & languages", social: "History, Geography & Civics", biz: "Business & Economics", arts: "Art, Design & Music", sports: "Sports & PE" };
const INTEL: Record<string, string> = { words: "Word smart", logic: "Number & logic smart", space: "Picture smart", body: "Body smart", music: "Music smart", people: "People smart", self: "Self smart", nature: "Nature smart" };
const READY: Record<string, string> = { self: "Self-knowledge", options: "Knowing the options", exams: "Entrance-exam awareness", family: "Family conversation", experience: "Real-world experience", plan: "A 12-month plan" };
const band = (v: number) => (v >= 65 ? "High" : v >= 40 ? "Moderate" : "Developing");
const bandCls = (v: number) => (v >= 65 ? "hi" : v >= 40 ? "md" : "lo");

/* ------------------------------------------------------------------ charts (inline SVG) */
function radarSvg(scores: Record<string, number>, size = 260) {
  const c = size / 2, R = size / 2 - 34;
  const pt = (i: number, v: number) => { const a = (Math.PI / 180) * (-90 + i * 60); return [c + Math.cos(a) * R * (v / 100), c + Math.sin(a) * R * (v / 100)]; };
  const poly = (vals: number[]) => vals.map((v, i) => pt(i, v).map((n) => n.toFixed(1)).join(",")).join(" ");
  let s = `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">`;
  for (const g of [25, 50, 75, 100]) s += `<polygon points="${poly(ORDER.map(() => g))}" fill="${g === 100 ? "#F7F8FC" : "none"}" stroke="#DDE2EE" stroke-width="1"/>`;
  ORDER.forEach((_, i) => { const [x, y] = pt(i, 100); s += `<line x1="${c}" y1="${c}" x2="${x}" y2="${y}" stroke="#DDE2EE"/>`; });
  s += `<polygon points="${poly(ORDER.map((k) => scores[k] || 0))}" fill="rgba(30,42,120,.16)" stroke="#1E2A78" stroke-width="2" stroke-linejoin="round"/>`;
  ORDER.forEach((k, i) => { const [x, y] = pt(i, scores[k] || 0); s += `<circle cx="${x}" cy="${y}" r="3.5" fill="#fff" stroke="${RIASEC[k].color}" stroke-width="2"/>`; const [lx, ly] = pt(i, 124); s += `<text x="${lx}" y="${ly - 2}" text-anchor="middle" font-size="12" font-weight="800" fill="${RIASEC[k].color}">${k}</text><text x="${lx}" y="${ly + 11}" text-anchor="middle" font-size="9.5" fill="#64748B">${scores[k] ?? 0}</text>`; });
  return s + "</svg>";
}
function barsSvg(rows: { label: string; value: number; color?: string }[], w = 520) {
  const h = rows.length * 26 + 18, lw = 170, bw = w - lw - 46;
  let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" xmlns="http://www.w3.org/2000/svg" style="max-width:${w}px">`;
  for (const t of [0, 40, 65, 100]) { const x = lw + (bw * t) / 100; s += `<line x1="${x}" y1="4" x2="${x}" y2="${h - 14}" stroke="${t === 40 || t === 65 ? "#E4E8F2" : "#EEF1F7"}" stroke-dasharray="${t === 40 || t === 65 ? "3 3" : ""}"/><text x="${x}" y="${h - 2}" font-size="8.5" text-anchor="middle" fill="#94A3B8">${t}</text>`; }
  rows.forEach((r, i) => { const y = 8 + i * 26; const v = Math.max(0, Math.min(100, r.value || 0)); s += `<text x="0" y="${y + 12}" font-size="11" fill="#1F2937">${esc(r.label)}</text><rect x="${lw}" y="${y + 3}" width="${bw}" height="12" rx="6" fill="#EEF1F7"/><rect x="${lw}" y="${y + 3}" width="${(bw * v) / 100}" height="12" rx="6" fill="${r.color || "#1E2A78"}"/><text x="${lw + bw + 8}" y="${y + 13}" font-size="11" font-weight="700" fill="#0B1020">${v}</text>`; });
  return s + "</svg>";
}
function trendSvg(points: { label: string; value: number }[], w = 520, h = 150) {
  if (points.length < 2) return "";
  const px = (i: number) => 30 + (i * (w - 60)) / (points.length - 1), py = (v: number) => h - 24 - ((h - 44) * v) / 100;
  let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px" xmlns="http://www.w3.org/2000/svg">`;
  for (const t of [0, 50, 100]) s += `<line x1="24" x2="${w - 20}" y1="${py(t)}" y2="${py(t)}" stroke="#EEF1F7"/><text x="4" y="${py(t) + 3}" font-size="8.5" fill="#94A3B8">${t}</text>`;
  s += `<polyline fill="none" stroke="#1E2A78" stroke-width="2" points="${points.map((p, i) => `${px(i)},${py(p.value)}`).join(" ")}"/>`;
  points.forEach((p, i) => { s += `<circle cx="${px(i)}" cy="${py(p.value)}" r="3.5" fill="#fff" stroke="#1E2A78" stroke-width="2"/><text x="${px(i)}" y="${py(p.value) - 8}" font-size="9.5" text-anchor="middle" font-weight="700">${p.value}</text><text x="${px(i)}" y="${h - 6}" font-size="8.5" text-anchor="middle" fill="#64748B">${esc(p.label)}</text>`; });
  return s + "</svg>";
}

/* ------------------------------------------------------------------ the document shell */
const CSS = `
@page{size:A4;margin:14mm 14mm 16mm}
*{box-sizing:border-box}body{font-family:Inter,"Segoe UI",system-ui,-apple-system,sans-serif;color:#0B1020;margin:0;font-size:11.5px;line-height:1.55;background:#EEF1F7}
.page{background:#fff;max-width:210mm;margin:16px auto;padding:16mm 15mm;box-shadow:0 2px 14px rgba(15,23,42,.08);page-break-after:always;position:relative}
.page:last-child{page-break-after:auto}
@media print{body{background:#fff}.page{margin:0;box-shadow:none;padding:0;max-width:none}.noprint{display:none!important}}
.bar-top{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #E4E8F2;padding-bottom:6px;margin-bottom:14px;font-size:9.5px;color:#64748B;letter-spacing:.04em}
.bar-top b{color:#1E2A78;letter-spacing:.12em;text-transform:uppercase}
h1{font-size:28px;letter-spacing:-.03em;margin:0;line-height:1.15}
h2{font-size:15px;letter-spacing:-.01em;margin:0 0 4px;color:#0B1020;display:flex;gap:8px;align-items:baseline}
h2 .n{color:#B7791F;font-size:11px;font-weight:800;letter-spacing:.1em}
h3{font-size:12.5px;margin:12px 0 4px}
.lead{color:#475569;margin:0 0 10px}
.sec{margin:0 0 16px;page-break-inside:avoid}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.grid4{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.card{border:1px solid #E4E8F2;border-radius:10px;padding:10px 12px;background:#fff;page-break-inside:avoid}
.kpi{border:1px solid #E4E8F2;border-radius:10px;padding:9px 11px;background:#FAFBFE}.kpi .l{font-size:9px;letter-spacing:.12em;text-transform:uppercase;color:#64748B;font-weight:700}.kpi .v{font-size:17px;font-weight:800;letter-spacing:-.02em;margin-top:2px}.kpi .h{font-size:10px;color:#64748B}
table{border-collapse:collapse;width:100%;margin:4px 0 6px;font-size:10.8px}th,td{border-bottom:1px solid #EEF1F7;padding:5px 6px;text-align:left;vertical-align:top}th{background:#F6F7FB;font-size:9.5px;letter-spacing:.06em;text-transform:uppercase;color:#475569;border-bottom:1px solid #E4E8F2}
.tag{display:inline-block;border-radius:99px;padding:1px 7px;font-size:9.5px;font-weight:700}.hi{background:#E7F6EF;color:#137A57}.md{background:#EEF2FF;color:#1E2A78}.lo{background:#FFF4E5;color:#9A5B00}
.chip{display:inline-block;border:1px solid #DCE3F7;background:#F3F6FF;color:#1E2A78;border-radius:99px;padding:1px 8px;margin:1px 3px 1px 0;font-size:10px;font-weight:600}
.code{display:inline-flex;gap:4px}.code span{width:30px;height:30px;border-radius:8px;color:#fff;font-weight:800;font-size:15px;display:inline-flex;align-items:center;justify-content:center}
.muted{color:#64748B}.small{font-size:10px}.note{background:#F6F7FB;border-left:3px solid #1E2A78;padding:8px 10px;border-radius:6px;margin:8px 0}.warn{background:#FFF8EB;border-left-color:#B7791F}
ol,ul{margin:4px 0 4px 18px;padding:0}li{margin:2px 0}
.sig{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;margin-top:26px}.sig div{border-top:1px solid #94A3B8;padding-top:5px;font-size:10px;color:#475569}
.lines div{border-bottom:1px solid #DDE2EE;height:22px}
.foot{position:absolute;left:15mm;right:15mm;bottom:8mm;display:flex;justify-content:space-between;font-size:8.5px;color:#94A3B8}
@media print{.foot{position:static;margin-top:16px}}
.cover{background:linear-gradient(160deg,#0F1B4D 0%,#1E2A78 55%,#3B2C8F 100%);color:#fff;min-height:265mm;display:flex;flex-direction:column;padding:18mm 16mm}
@media print{.cover{min-height:265mm;padding:18mm 16mm;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
.cover .eb{font-size:10px;letter-spacing:.22em;text-transform:uppercase;color:#E8C77A;font-weight:700}
.cover h1{color:#fff;font-size:34px;margin-top:10px}.cover .who{margin-top:auto;border-top:1px solid rgba(255,255,255,.25);padding-top:14px;display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.cover .who div .l{font-size:9px;letter-spacing:.14em;text-transform:uppercase;color:rgba(255,255,255,.6)}.cover .who div .v{font-size:13px;font-weight:700;margin-top:2px}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
`;
function shell(title: string, pages: string[]) {
  const when = new Date().toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>
  <div class="noprint" style="position:sticky;top:0;z-index:9;background:#0B1020;color:#fff;padding:10px 16px;display:flex;gap:12px;align-items:center;justify-content:space-between;font-size:12px">
    <span><b>${esc(title)}</b> · ${pages.length} pages · A4</span>
    <button onclick="window.print()" style="background:#E8C77A;color:#0B1020;border:0;border-radius:8px;padding:8px 16px;font-weight:700;cursor:pointer">Print / Save as PDF</button></div>
  ${pages.map((p, i) => p.replace("{{FOOT}}", `<div class="foot"><span>${SCHOOL} · AI Smart Counsellor · Confidential</span><span>Page ${i + 1} of ${pages.length} · generated ${when}</span></div>`)).join("")}
  </body></html>`;
}
const page = (head: string, body: string) => `<section class="page"><div class="bar-top"><b>${SCHOOL}</b><span>${esc(head)}</span></div>${body}{{FOOT}}</section>`;
const sec = (n: number | string, title: string, lead: string, body: string) => `<div class="sec"><h2><span class="n">${n}</span>${esc(title)}</h2>${lead ? `<p class="lead">${lead}</p>` : ""}${body}</div>`;
const codeTiles = (code: string) => `<span class="code">${String(code || "").split("").map((k) => `<span style="background:${RIASEC[k]?.color || "#1E2A78"}">${k}</span>`).join("")}</span>`;
const kpi = (l: string, v: string, h = "") => `<div class="kpi"><div class="l">${esc(l)}</div><div class="v">${v}</div>${h ? `<div class="h">${esc(h)}</div>` : ""}</div>`;
/** Opens the print tab straight away (so pop-up blockers allow it), then fills it when ready. */
function preparing() {
  const w = window.open("", "_blank");
  if (w) w.document.write(`<!doctype html><title>Preparing report…</title><body style="font-family:system-ui;display:flex;align-items:center;justify-content:center;height:90vh;color:#475569">Preparing the report…</body>`);
  return w;
}
const fill = (w: Window | null, html: string) => { if (!w) return false; w.document.open(); w.document.write(html); w.document.close(); return true; };

/* ------------------------------------------------------------------ the full report */
export async function printFullReport(data: any, opts: { lib?: any } = {}) {
  const w = preparing();
  const lib = opts.lib || (await api("/api/cs/library").catch(() => null));
  return fill(w, shell(`${data.student.name} — ${data.report.bandName} report`, reportPages(data, lib)));
}
function reportPages(data: any, lib: any): string[] {
  const R = data.report, st = data.student;
  const careerLib: Record<string, any> = Object.fromEntries((lib?.careers || []).map((c: any) => [c.id, c]));
  const junior = R.band === "explorer";
  const head = `${st.name} · ${R.bandName} report`;
  const pages: string[] = [];
  const done = fmtDate(data.completed_at);
  const measures = junior ? ["Interests", "Multiple intelligences", "Personality", "Learning style", "Reasoning puzzles"] : ["Interests (Holland RIASEC)", "Personality (Big Five)", "Aptitude (5 areas)", "Emotional intelligence", "Work values", "Subject liking", "Learning style", ...(R.readiness ? ["Career readiness"] : [])];

  // 1 — cover
  pages.push(`<section class="page cover"><div class="eb">${SCHOOL} · Bengaluru · CBSE</div>
    <div style="margin-top:44mm"><div class="eb" style="color:rgba(255,255,255,.7)">Career guidance &amp; psychometric assessment</div><h1>${junior ? "Discover Me — Interests &amp; Strengths Report" : "Career &amp; Stream Guidance Report"}</h1>
    <p style="font-size:14px;color:rgba(255,255,255,.8);max-width:130mm;margin-top:10px">A complete picture of ${esc(st.name.split(" ")[0])}'s interests, personality, abilities and values — and what they point to for subjects, streams, courses and careers.</p>
    <div style="margin-top:16px;display:flex;align-items:center;gap:14px">${codeTiles(R.code)}<span style="font-size:12px;color:rgba(255,255,255,.8)">Holland code · ${R.top.map((t: any) => esc(t.name)).join(" + ")}</span></div></div>
    <div class="who"><div><div class="l">Student</div><div class="v">${esc(st.name)}</div></div><div><div class="l">Class</div><div class="v">${esc(st.grade)} ${esc(st.section || "")}</div></div><div><div class="l">Admission no.</div><div class="v">${esc(st.admission_no)}</div></div>
      <div><div class="l">Assessment</div><div class="v">${esc(R.bandName)}${R.attempt ? ` · attempt ${R.attempt}` : ""}</div></div><div><div class="l">Completed</div><div class="v">${done}</div></div><div><div class="l">Report ID</div><div class="v">CS-${String(data.id).padStart(6, "0")}</div></div></div>
    <p style="font-size:9.5px;color:rgba(255,255,255,.55);margin-top:12px">Confidential. Prepared for the student, their parents or guardians and authorised school staff. This report is guidance to support a conversation — it is not a diagnosis, a test of intelligence or a verdict on the student's future.</p></section>`);

  // 2 — profile, executive summary, how to read
  const keyCareers = (R.careers || []).slice(0, 3).map((c: any) => `${esc(c.title)} <span class="muted">${c.match}%</span>`).join("<br/>") || (R.someday || []).slice(0, 3).map((c: any) => esc(c.title)).join("<br/>");
  const kp = junior
    ? [kpi("Holland code", R.code, R.top.map((t: any) => t.nick).join(" · ")), kpi("Top strength", esc(R.strengths?.[0]?.name || "—"), "multiple intelligences"), kpi("Learns best by", esc(R.style?.name || "—"), "learning style"), kpi("Reliability", esc(R.quality?.level || "—"), `${R.quality?.completion ?? 100}% answered`)]
    : [kpi("Holland code", R.code, R.top.map((t: any) => t.nick).join(" · ")), R.band === "navigator" && R.streams ? kpi("Best stream fit", esc(R.streams[0].short || R.streams[0].name), `${R.streams[0].fit}% fit`) : kpi("Top career", esc(R.careers?.[0]?.title || "—"), `${R.careers?.[0]?.match ?? ""}% match`), kpi("Aptitude", `${R.aptOverall ?? "—"}%`, `strongest: ${R.aptRanked?.[0]?.name || "—"}`), kpi("Reliability", esc(R.quality?.level || "—"), `${R.quality?.completion ?? 100}% answered`)];
  pages.push(page(head, `
    ${sec("01", "Student profile", "", `<table><tr><th>Name</th><td>${esc(st.name)}</td><th>Class</th><td>${esc(st.grade)} ${esc(st.section || "")}</td></tr><tr><th>Admission no.</th><td>${esc(st.admission_no)}</td><th>Board</th><td>CBSE</td></tr>
      <tr><th>Assessment</th><td>${esc(R.bandName)} (${junior ? "Grades 5–7" : R.band === "navigator" ? "Grades 8–10" : "Grades 11–12"})</td><th>Completed</th><td>${done}</td></tr><tr><th>Questions</th><td>${R.total} items, ${R.answered} answered</td><th>Attempt</th><td>${R.attempt || 1}${R.attempt > 1 ? " (new questions — none repeated from earlier attempts)" : ""}</td></tr>
      <tr><th>Dimensions</th><td colspan="3">${measures.map((m) => `<span class="chip">${esc(m)}</span>`).join("")}</td></tr></table>`)}
    ${sec("02", "Executive summary", "The five things to know, at a glance.", `<div class="grid4">${kp.join("")}</div>
      <div class="grid2" style="margin-top:10px"><div class="card"><h3 style="margin-top:0">What the profile says</h3>${(R.summary || []).map((s: string) => `<p style="margin:0 0 5px">${esc(s)}</p>`).join("")}</div>
      <div class="card"><h3 style="margin-top:0">${junior ? "Worlds to explore" : "Strongest career matches"}</h3><p style="margin:0">${junior ? (R.clusters || []).map((c: any) => `<b>${esc(c.title)}</b> — ${esc(c.examples.slice(0, 4).join(", "))}`).join("<br/>") : keyCareers}</p>
      ${!junior && R.band === "navigator" && R.streams ? `<h3>Recommended stream after Class 10</h3><p style="margin:0"><b>${esc(R.streams[0].name)}</b> (${R.streams[0].fit}% fit)${R.streams[1] && R.streams[1].fit >= R.streams[0].fit - 6 ? `, with <b>${esc(R.streams[1].name)}</b> (${R.streams[1].fit}%) a close alternative` : ""}.</p>` : ""}</div></div>`)}
    ${sec("03", "How to read this report", "", `<div class="grid3"><div class="card"><b>Scores run 0–100.</b><br/><span class="muted">For statements, 0 means “strongly disagree” to every item and 100 means “strongly agree”. For reasoning questions it is the percentage answered correctly.</span></div>
      <div class="card"><b>Three bands.</b><br/><span class="tag hi">High 65+</span> <span class="tag md">Moderate 40–64</span> <span class="tag lo">Developing &lt;40</span><br/><span class="muted">Bands compare the student with themself — which interests and strengths stand out most.</span></div>
      <div class="card"><b>Reliability: ${esc(R.quality?.level || "—")}.</b><br/><span class="muted">${esc(R.quality?.text || "")}</span>${R.quality?.notes?.length ? `<br/><span class="small">${R.quality.notes.map(esc).join(" ")}</span>` : ""}</div></div>
      <div class="note">The recommendation blends what the student <b>enjoys</b> (interests, subjects), what they are <b>good at</b> (aptitude and school marks) and what they <b>value</b>. Interests carry the most weight because they predict long-term satisfaction and persistence best; marks and aptitude show readiness.</div>`)}
  `));

  // 3 — interests + personality
  const riasecRows = ORDER.map((k) => `<tr><td><b style="color:${RIASEC[k].color}">${k}</b> ${RIASEC[k].name} <span class="muted">· ${RIASEC[k].nick}</span></td><td style="width:44px"><b>${R.riasec[k] ?? 0}</b></td><td style="width:78px"><span class="tag ${bandCls(R.riasec[k] || 0)}">${band(R.riasec[k] || 0)}</span></td><td class="small">${RIASEC[k].blurb}</td></tr>`).join("");
  const pers = R.personality?.traits || [];
  pages.push(page(head, `
    ${sec("04", "Interests — Holland (RIASEC) profile", "Holland's theory groups work interests into six types. People are most satisfied and successful in work that matches their strongest two or three types.", `<div class="grid2" style="grid-template-columns:270px 1fr;align-items:center"><div>${radarSvg(R.riasec)}</div><div><p style="margin:0 0 6px">Holland code <b>${codeTiles(R.code)}</b></p>
      ${R.top.map((t: any) => `<p style="margin:0 0 6px"><b style="color:${RIASEC[t.key].color}">${esc(t.name)} — ${esc(t.nick)} (${t.score})</b><br/><span class="small">${esc(RIASEC[t.key].blurb)} Typical fields: ${esc(RIASEC[t.key].work)}.</span></p>`).join("")}</div></div>
      <table><tr><th>Type</th><th>Score</th><th>Band</th><th>Meaning</th></tr>${riasecRows}</table>`)}
    ${pers.length ? sec("05", "Personality — work style (Big Five)", "The Big Five is the most widely researched model of personality. There are no good or bad scores — each pattern suits different kinds of work.", `${barsSvg(pers.map((t: any) => ({ label: t.name, value: t.score, color: "#7C5CE0" })))}
      <table><tr><th>Trait</th><th>Score</th><th>What it suggests</th><th>Where it helps</th></tr>${pers.map((t: any) => `<tr><td><b>${esc(t.name)}</b></td><td>${t.score}</td><td>${esc(t.text)}</td><td class="small">${esc(t.work)}</td></tr>`).join("")}</table>
      <p class="small muted">${esc(R.personality.headline)} Personality scores were adjusted for reverse-worded statements.</p>`) : ""}
  `));

  // 4 — abilities, EQ, values, subjects, learning
  if (junior) {
    const intel = Object.entries(R.intelligences || {}).sort((a: any, b: any) => b[1] - a[1]);
    pages.push(page(head, `
      ${sec("06", "Strengths — multiple intelligences", "Based on Howard Gardner's idea that there are many ways to be smart. These show where the student shines right now.", barsSvg(intel.map(([k, v]: any) => ({ label: INTEL[k] || k, value: v, color: "#7C5CE0" }))))}
      ${R.style ? sec("07", `Learning style — ${R.style.name}`, esc(R.style.desc), `${barsSvg(Object.entries(R.style.scores || {}).map(([k, v]: any) => ({ label: ({ V: "Seeing (visual)", A: "Listening & talking", K: "Doing (hands-on)" } as any)[k] || k, value: v, color: "#263FA8" })))}<ul>${R.style.tips.map((t: string) => `<li>${esc(t)}</li>`).join("")}</ul>`) : ""}
      ${sec("08", "Reasoning puzzles", "Short, age-appropriate puzzles in numbers, words, patterns and shapes — a light first look at reasoning.", barsSvg(Object.entries(R.puzzles || {}).map(([k, v]: any) => ({ label: ({ num: "Numbers", verb: "Words", logic: "Patterns", space: "Shapes" } as any)[k] || k, value: v, color: "#1F9D74" }))))}
    `));
  } else {
    const eq = R.eq;
    pages.push(page(head, `
      ${sec("06", "Aptitude — reasoning abilities", `Correct answers in five reasoning areas. Overall <b>${R.aptOverall ?? "—"}%</b>. Aptitude grows with practice; it shows readiness today, not a ceiling.`, `${barsSvg((R.aptRanked || []).map((a: any) => ({ label: a.name, value: a.score, color: a.score >= 65 ? "#1F9D74" : a.score >= 40 ? "#1E2A78" : "#D97706" })))}
        <table><tr><th>Area</th><th>Score</th><th>Measures</th></tr>${(R.aptRanked || []).map((a: any) => `<tr><td><b>${esc(a.name)}</b> <span class="tag ${bandCls(a.score)}">${band(a.score)}</span></td><td>${a.score}%</td><td class="small">${APT_MEAN[a.key] || ""}</td></tr>`).join("")}</table>`)}
      ${eq ? sec("07", "Emotional intelligence & study habits", `Overall <b>${eq.overall}</b>. These skills predict how well a student copes with pressure, works in teams and keeps going — as important as marks for the years ahead.`, `${barsSvg(eq.areas.map((a: any) => ({ label: a.name, value: a.score, color: "#1F9D74" })))}
        <p style="margin:4px 0"><b>Strongest:</b> ${esc(eq.strongest.name)}. <b>Area to grow:</b> ${esc(eq.focus.name)} — ${esc(eq.focus.tip)}</p>`) : ""}
      <div class="grid2">${sec("08", "Work values", "What the student wants from a career.", barsSvg(Object.entries(R.values || {}).sort((a: any, b: any) => b[1] - a[1]).map(([k, v]: any) => ({ label: VAL[k] || k, value: v, color: "#B7791F" })), 360))}
      ${sec("09", "Subject liking", "Enjoyment, regardless of marks.", barsSvg(Object.entries(R.subjects || {}).sort((a: any, b: any) => b[1] - a[1]).map(([k, v]: any) => ({ label: SUBJ[k] || k, value: v, color: "#263FA8" })), 360))}</div>
      ${R.style ? sec("10", `Learning style — ${R.style.name}`, esc(R.style.desc), `<ul>${R.style.tips.map((t: string) => `<li>${esc(t)}</li>`).join("")}</ul>`) : ""}
    `));
  }

  // 5 — school evidence + recommendation
  const ac = R.academics?.bySubject || [];
  const evidence = ac.length ? `<table><tr><th>Subject</th><th>Average %</th><th>Band</th></tr>${ac.map((s: any) => `<tr><td>${esc(s.subject)}</td><td>${s.pct}%</td><td><span class="tag ${bandCls(s.pct)}">${s.pct >= 75 ? "Strong" : s.pct >= 55 ? "Steady" : "Needs support"}</span></td></tr>`).join("")}</table><p class="small muted">Average of the two most recent examinations on the school record. Overall ${R.academics.overall ?? "—"}%.</p>` : `<p class="muted">No marks on record — the recommendation uses the assessment only.</p>`;
  if (junior) {
    pages.push(page(head, `
      ${sec("09", "Evidence from school", "", evidence)}
      ${sec("10", "Career families to explore", "At this age the aim is exploration, not choosing a career. These families match the strongest interests.", `<div class="grid2">${(R.clusters || []).map((c: any) => `<div class="card"><b>${esc(c.title)}</b><p class="small" style="margin:4px 0">${esc(c.examples.join(", "))}</p><b class="small">Try this year</b><ul class="small">${c.activities.map((a: string) => `<li>${esc(a)}</li>`).join("")}</ul></div>`).join("")}</div>
        ${R.someday?.length ? `<p><b>Jobs to read about:</b> ${R.someday.map((c: any) => esc(c.title)).join(", ")}</p>` : ""}`)}
      ${sec("11", "Action plan for this year", "", `<ol>${(R.nextSteps || []).map((s: string) => `<li>${esc(s)}</li>`).join("")}</ol>`)}
    `));
  } else {
    const cb = R.cbse;
    pages.push(page(head, `
      ${sec("11", "Evidence from school", "", evidence)}
      ${R.band === "navigator" && R.streams ? sec("12", "Stream recommendation after Class 10", "Interests 40% · aptitude 25% · subjects enjoyed 20% · marks 15%. A close second option is a genuine alternative, not a fallback.", `${barsSvg(R.streams.map((s: any, i: number) => ({ label: s.name, value: s.fit, color: i === 0 ? "#1E2A78" : "#94A3B8" })))}
        <table><tr><th>Stream</th><th>Fit</th><th>Why it fits</th><th>Watch</th></tr>${R.streams.map((s: any) => `<tr><td><b>${esc(s.name)}</b></td><td>${s.fit}%</td><td class="small">${esc(s.why.join("; ") || "—")}</td><td class="small">${esc(s.watch.join("; ") || "—")}</td></tr>`).join("")}</table>`) : ""}
      ${cb ? sec("13", "CBSE Class 11 subject plan", "Suggested combinations for the two best-fit streams.", `<div class="grid2">${cb.plans.map((p: any) => `<div class="card"><b>${esc(p.name)}</b><p class="small" style="margin:4px 0"><b>Core:</b> ${esc(p.core.join(", "))}</p><p class="small" style="margin:0"><b>Fifth / sixth subject:</b> ${esc(p.fifth.join(", "))}</p></div>`).join("")}</div><ul class="small">${cb.notes.map((n: string) => `<li>${esc(n)}</li>`).join("")}</ul>`) : ""}
      ${R.readiness ? sec("12", `Career readiness · ${R.readinessOverall}%`, "How prepared the student is to make and act on a decision.", barsSvg(Object.entries(R.readiness).map(([k, v]: any) => ({ label: READY[k] || k, value: v, color: v >= 60 ? "#1F9D74" : "#D97706" })))) : ""}
    `));
    // 6 — careers
    const rows = (R.careers || []).map((c: any, i: number) => { const d = careerLib[c.id] || {}; return `<tr><td>${i + 1}</td><td><b>${esc(c.title)}</b><br/><span class="small muted">${esc(c.cluster)} · ${esc(c.code)}</span></td><td><b>${c.match}%</b></td><td class="small">${esc((c.why || []).join("; ") || "—")}</td><td class="small">${esc((d.courses || []).slice(0, 2).join("; "))}<br/><span class="muted">via ${esc((d.exams || []).slice(0, 2).join(", "))}</span></td><td class="small">${c.salary ? `₹${c.salary[0]}–${c.salary[1]} L` : "Varies"}<br/><span class="muted">${esc(c.outlook || "")}</span></td></tr>`; }).join("");
    pages.push(page(head, `
      ${sec(R.band === "navigator" ? "14" : "13", "Career matches", "Interests 45% · aptitude 20% · subjects 15% · values 10% · marks 10%. Salaries are indicative annual ranges in India (entry–mid-career, ₹ lakh).", `<table><tr><th>#</th><th>Career</th><th>Match</th><th>Why it fits</th><th>Route</th><th>Pay · outlook</th></tr>${rows}</table>`)}
      ${R.future?.length ? sec(R.band === "navigator" ? "15" : "14", "Future-ready careers (2030 and beyond)", "Careers growing fastest in India, ranked by how well they fit this profile — based on the World Economic Forum <i>Future of Jobs 2025</i> findings for India and national missions in semiconductors, clean energy, EVs and space.", `<table><tr><th>Career</th><th>Fit</th><th>Why it is growing</th></tr>${R.future.map((f: any) => `<tr><td><b>${esc(f.title)}</b><br/><span class="small muted">${esc(f.cluster)}</span></td><td>${f.match}%</td><td class="small">${esc(f.note)}</td></tr>`).join("")}</table>`) : ""}
      ${R.courses?.length ? sec(R.band === "navigator" ? "16" : "15", "Courses after Class 12 and entrance exams", "", `<table><tr><th>Course</th><th>Years</th><th>Entrance</th><th>Leads to</th></tr>${R.courses.map((k: any) => `<tr><td>${esc(k.title)}</td><td>${k.years}</td><td class="small">${esc(k.exams.slice(0, 3).join(", "))}</td><td class="small">${esc(k.for)}</td></tr>`).join("")}</table>`) : ""}
    `));
  }

  // 7 — plan, wellbeing, sign-off, glossary
  const growth = R.growth || [];
  pages.push(page(head, `
    ${sec("✓", "Action plan", "Small steps over the next twelve months. Review this plan with the counsellor each term.", `<div class="grid2"><div class="card"><h3 style="margin-top:0">Next three months</h3><ol>${(R.nextSteps || []).map((s: string) => `<li>${esc(s)}</li>`).join("")}</ol></div>
      <div class="card"><h3 style="margin-top:0">Skills to build</h3>${growth.length ? `<ul>${growth.map((g: string) => `<li>${esc(g)}</li>`).join("")}</ul>` : `<p class="muted">No specific gaps — keep building on current strengths.</p>`}</div></div>`)}
    ${sec("♥", "Wellbeing and support", "", `<div class="note warn">Choosing a path can feel stressful. That is normal. If the student ever feels overwhelmed, anxious or low, they can talk to the school counsellor in confidence. In India, free support is available from <b>Tele-MANAS 14416</b> (mental health, 24×7), <b>CHILDLINE 1098</b> and <b>112</b> in an emergency.</div>`)}
    ${sec("✎", "Counsellor's remarks", "To be completed in the counselling session.", `<div class="lines"><div></div><div></div><div></div><div></div><div></div></div>
      <div class="sig"><div>Student</div><div>Parent / guardian</div><div>School counsellor</div></div>`)}
    ${sec("i", "Glossary and method", "", `<table class="small"><tr><th style="width:24%">Term</th><th>Meaning</th></tr>
      <tr><td>Holland code (RIASEC)</td><td>The student's three strongest interest types, from John Holland's model used in career guidance worldwide.</td></tr>
      ${junior ? "" : `<tr><td>Big Five</td><td>Five broad personality traits — openness, conscientiousness, extraversion, agreeableness and emotional steadiness.</td></tr><tr><td>Aptitude</td><td>Reasoning ability in five areas, measured by timed-free multiple-choice questions; questions with numbers are generated afresh for every attempt.</td></tr><tr><td>Stream</td><td>The Class 11–12 subject group (Science PCM/PCB, Commerce, Humanities, or a vocational route).</td></tr>`}
      <tr><td>Reliability</td><td>A check of attention, consistency on opposite-worded statements and variety of answers.</td></tr>
      <tr><td>Match / fit %</td><td>How closely a career or stream lines up with the whole profile — not a probability of success.</td></tr></table>
      <p class="small muted">Method: each attempt draws a fresh set of questions from a large bank, so a retest never repeats earlier questions; question and option order are shuffled. Scores are combined with the student's own school marks. Figures for salaries and outlooks are indicative and change over time; check official sources (NTA, CBSE, university and council websites) before applying. This report supports — and does not replace — a conversation between the student, family and counsellor.</p>`)}
  `));
  return pages;
}

/* ------------------------------------------------------------------ the career portfolio */
export async function printPortfolio(qs = "") {
  const w = preparing();
  const [p, lib]: any = await Promise.all([api(`/api/cs/portfolio${qs}`), api("/api/cs/library").catch(() => null)]);
  const st = p.student;
  const head = `${st.name} · Career portfolio`;
  const pages: string[] = [];
  const att = p.attempts || [];
  pages.push(`<section class="page cover"><div class="eb">${SCHOOL} · AI Smart Counsellor</div>
    <div style="margin-top:44mm"><div class="eb" style="color:rgba(255,255,255,.7)">Take it with you</div><h1>Career Portfolio</h1>
    <p style="font-size:14px;color:rgba(255,255,255,.82);max-width:135mm;margin-top:10px">Every assessment, the careers and courses ${esc(st.name.split(" ")[0])} shortlisted, the roadmap progress and the latest full report — a record to keep after school.</p></div>
    <div class="who"><div><div class="l">Student</div><div class="v">${esc(st.name)}</div></div><div><div class="l">Class</div><div class="v">${esc(st.grade)} ${esc(st.section || "")}</div></div><div><div class="l">Admission no.</div><div class="v">${esc(st.admission_no)}</div></div>
      <div><div class="l">Assessments</div><div class="v">${att.length}</div></div><div><div class="l">Shortlisted</div><div class="v">${p.saved.length}</div></div><div><div class="l">Issued</div><div class="v">${fmtDate(p.generated)}</div></div></div>
    <p style="font-size:9.5px;color:rgba(255,255,255,.55);margin-top:12px">Students can use LearnX only while they are enrolled at ${SCHOOL}. Keep this portfolio — after leaving, sign-in stops and the school keeps the original records.</p></section>`);
  const last = att[att.length - 1];
  pages.push(page(head, `
    ${sec("01", "Assessment history", att.length ? "How interests have developed over time. Interests often shift in the teenage years — that is expected." : "No assessment taken yet.", att.length ? `<table><tr><th>Date</th><th>Assessment</th><th>Class</th><th>Code</th><th>Top matches</th><th>Stream fit</th><th>Reliability</th></tr>${att.map((a: any) => `<tr><td>${fmtDate(a.completed_at)}</td><td>${esc(a.bandName)}</td><td>Grade ${a.grade_level}</td><td>${codeTiles(a.code)}</td><td class="small">${esc(a.topCareers.map((c: any) => c.title).join(", "))}</td><td class="small">${esc(a.stream || "—")}</td><td>${esc(a.quality || "—")}</td></tr>`).join("")}</table>
      ${att.length > 1 ? `<h3>Interest trends</h3><div class="grid3">${ORDER.map((k) => `<div class="card"><b style="color:${RIASEC[k].color}">${k} · ${RIASEC[k].name}</b>${trendSvg(att.map((a: any) => ({ label: String(a.completed_at).slice(2, 7), value: a.riasec?.[k] ?? 0 })), 220, 110)}</div>`).join("")}</div>` : last ? `<div style="display:flex;justify-content:center">${radarSvg(last.riasec || {}, 240)}</div>` : ""}` : "")}
  `));
  pages.push(page(head, `
    ${sec("02", "Shortlist", "Careers and courses saved while exploring.", p.saved.length ? `<table><tr><th>Type</th><th>Title</th><th>Route</th><th>Saved</th></tr>${p.saved.map((x: any) => `<tr><td>${x.kind === "career" ? "Career" : "Course"}</td><td><b>${esc(x.title)}</b></td><td class="small">${esc(x.detail)}</td><td class="small">${fmtDate(x.saved_at)}</td></tr>`).join("")}</table>` : `<p class="muted">Nothing shortlisted yet.</p>`)}
    ${sec("03", "Roadmaps", "Steps toward the shortlisted careers, and what is already done.", p.roadmaps.length ? p.roadmaps.map((r: any) => `<div class="card" style="margin-bottom:8px"><b>${esc(r.career)}</b> <span class="muted small">· ${r.done} of ${r.total} steps done</span><div class="grid4" style="margin-top:6px">${r.phases.map((ph: any) => `<div><div class="small" style="font-weight:700">${esc(ph.title)}</div><div class="small muted">${esc(ph.when)}</div><ul class="small" style="list-style:none;margin-left:0">${ph.items.map((it: any) => `<li>${it.done ? "☑" : "☐"} ${esc(it.text)}</li>`).join("")}</ul></div>`).join("")}</div></div>`).join("") : `<p class="muted">Open a roadmap from any career to start one.</p>`)}
    ${sec("04", "Before you leave school", "", `<ul><li>Save this portfolio and your latest report as PDF (use “Print / Save as PDF”).</li><li>Ask the school office for your transfer certificate, mark sheets and character certificate.</li><li>Note your entrance-exam registrations, user IDs and deadlines somewhere safe.</li><li>Keep your certificates, project work and competition results together — they form your college portfolio.</li></ul>`)}
  `));
  if (p.latest) pages.push(...reportPages({ id: p.latest.id, completed_at: p.latest.completed_at, student: st, report: p.latest.report }, lib));
  return fill(w, shell(`${st.name} — Career portfolio`, pages));
}
