// Paper Studio — diagram library. Every diagram is plain SVG drawn here (print-safe, no
// external images), so papers print the same on any printer. Labelled diagrams return the
// answer for each letter marker, which the answer key uses.

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="Arial, Helvetica, sans-serif" style="max-width:100%;height:auto">${body}</svg>`;
const txt = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.size || 13}" text-anchor="${o.anchor || "middle"}" font-weight="${o.weight || 400}" fill="${o.fill || "#111"}">${esc(s)}</text>`;
/** A letter marker: leader line from the part to a circled letter. */
const mark = (x1, y1, x2, y2, letter) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#111" stroke-width="1"/><circle cx="${x1}" cy="${y1}" r="2.2" fill="#111"/>` +
  `<circle cx="${x2 + (x2 >= x1 ? 11 : -11)}" cy="${y2}" r="10" fill="#fff" stroke="#111" stroke-width="1.2"/>` + txt(x2 + (x2 >= x1 ? 11 : -11), y2 + 4.5, letter, { size: 12, weight: 700 });
const arrow = (x1, y1, x2, y2, c = "#111") => {
  const a = Math.atan2(y2 - y1, x2 - x1), h = 8;
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="1.6"/><path d="M${x2} ${y2} L${x2 - h * Math.cos(a - 0.4)} ${y2 - h * Math.sin(a - 0.4)} L${x2 - h * Math.cos(a + 0.4)} ${y2 - h * Math.sin(a + 0.4)} Z" fill="${c}"/>`;
};

/* ------------------------------------------------------------------ picture icons (KG / primary) */
const ICONS = {
  apple: (x, y, s) => `<g transform="translate(${x},${y}) scale(${s / 40})"><path d="M20 11c-6-5-17-2-17 10 0 11 8 18 17 16 9 2 17-5 17-16 0-12-11-15-17-10z" fill="#f87171" stroke="#111" stroke-width="1.5"/><path d="M20 11c0-4 2-7 5-9" stroke="#111" stroke-width="2" fill="none"/><path d="M22 7c4-4 10-3 11 0-4 3-9 3-11 0z" fill="#4ade80" stroke="#111"/></g>`,
  star: (x, y, s) => `<g transform="translate(${x},${y}) scale(${s / 40})"><path d="M20 2l5.3 11.6 12.7 1.4-9.5 8.6 2.7 12.5L20 29.8 8.8 36.1l2.7-12.5L2 15l12.7-1.4z" fill="#fde047" stroke="#111" stroke-width="1.5"/></g>`,
  ball: (x, y, s) => `<g transform="translate(${x},${y}) scale(${s / 40})"><circle cx="20" cy="20" r="17" fill="#60a5fa" stroke="#111" stroke-width="1.5"/><path d="M3 20h34M20 3c-8 9-8 25 0 34M20 3c8 9 8 25 0 34" stroke="#111" fill="none"/></g>`,
  fish: (x, y, s) => `<g transform="translate(${x},${y}) scale(${s / 40})"><ellipse cx="17" cy="20" rx="14" ry="9" fill="#fb923c" stroke="#111" stroke-width="1.5"/><path d="M30 20l9-8v16z" fill="#fb923c" stroke="#111" stroke-width="1.5"/><circle cx="10" cy="18" r="1.8" fill="#111"/></g>`,
  flower: (x, y, s) => `<g transform="translate(${x},${y}) scale(${s / 40})"><path d="M20 22v17" stroke="#15803d" stroke-width="2.5"/>${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="${20 + 7 * Math.cos((a * Math.PI) / 180)}" cy="${14 + 7 * Math.sin((a * Math.PI) / 180)}" rx="6" ry="6" fill="#f472b6" stroke="#111"/>`).join("")}<circle cx="20" cy="14" r="4.5" fill="#fde047" stroke="#111"/></g>`,
  balloon: (x, y, s) => `<g transform="translate(${x},${y}) scale(${s / 40})"><ellipse cx="20" cy="15" rx="11" ry="13" fill="#a78bfa" stroke="#111" stroke-width="1.5"/><path d="M20 28c-2 4 2 6 0 11" stroke="#111" fill="none"/></g>`,
  pencil: (x, y, s) => `<g transform="translate(${x},${y}) scale(${s / 40})"><rect x="14" y="2" width="12" height="27" fill="#facc15" stroke="#111" stroke-width="1.5"/><path d="M14 29h12l-6 9z" fill="#fde68a" stroke="#111" stroke-width="1.5"/><rect x="14" y="2" width="12" height="5" fill="#f472b6" stroke="#111"/></g>`,
  tree: (x, y, s) => `<g transform="translate(${x},${y}) scale(${s / 40})"><rect x="17" y="24" width="6" height="14" fill="#92400e" stroke="#111"/><circle cx="20" cy="15" r="13" fill="#4ade80" stroke="#111" stroke-width="1.5"/></g>`,
  kite: (x, y, s) => `<g transform="translate(${x},${y}) scale(${s / 40})"><path d="M20 2l12 14-12 18L8 16z" fill="#f87171" stroke="#111" stroke-width="1.5"/><path d="M20 2v32M8 16h24" stroke="#111"/><path d="M20 34c3 2-3 3 0 5" stroke="#111" fill="none"/></g>`,
  heart: (x, y, s) => `<g transform="translate(${x},${y}) scale(${s / 40})"><path d="M20 35C6 25 3 18 3 12a8 8 0 0117-2 8 8 0 0117 2c0 6-3 13-17 23z" fill="#fb7185" stroke="#111" stroke-width="1.5"/></g>`,
};
export const ICON_NAMES = { apple: "apples", star: "stars", ball: "balls", fish: "fish", flower: "flowers", balloon: "balloons", pencil: "pencils", tree: "trees", kite: "kites", heart: "hearts" };

function objects({ icon = "apple", n = 5, size = 38, perRow = 5 }) {
  const rows = Math.ceil(n / perRow), w = Math.min(n, perRow) * (size + 10) + 16, h = rows * (size + 10) + 12;
  let b = `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="10" fill="#fff" stroke="#cbd5e1"/>`;
  for (let i = 0; i < n; i++) b += (ICONS[icon] || ICONS.apple)(10 + (i % perRow) * (size + 10), 8 + Math.floor(i / perRow) * (size + 10), size);
  return { svg: svg(w, h, b), alt: `${n} ${ICON_NAMES[icon] || icon}` };
}
function twoGroups({ icon = "star", a = 3, b = 5 }) {
  const box = (x, n, L) => { let s = `<rect x="${x}" y="1" width="180" height="120" rx="10" fill="#fff" stroke="#94a3b8"/>`; for (let i = 0; i < n; i++) s += (ICONS[icon] || ICONS.star)(x + 10 + (i % 5) * 33, 10 + Math.floor(i / 5) * 36, 30); return s + txt(x + 90, 140, L, { weight: 700 }); };
  return { svg: svg(380, 150, box(1, a, "Group A") + box(199, b, "Group B")), alt: `Group A has ${a}, Group B has ${b}` };
}
function numberLine({ from = 0, to = 10, step = 1, blanks = [], marks = [] }) {
  const n = Math.round((to - from) / step), w = Math.max(320, n * 40 + 60), dx = (w - 60) / n;
  let b = arrow(20, 40, w - 10, 40) + `<line x1="30" y1="40" x2="20" y2="40" stroke="#111"/>`;
  for (let i = 0; i <= n; i++) {
    const v = +(from + i * step).toFixed(2), x = 30 + i * dx;
    b += `<line x1="${x}" y1="33" x2="${x}" y2="47" stroke="#111" stroke-width="1.4"/>`;
    b += blanks.includes(v) ? `<rect x="${x - 13}" y="54" width="26" height="20" fill="#fff" stroke="#111"/>` : txt(x, 68, String(v));
    if (marks.includes(v)) b += `<circle cx="${x}" cy="40" r="5" fill="#2563eb"/>`;
  }
  return { svg: svg(w, 82, b), alt: `Number line from ${from} to ${to}` };
}
function clock({ h = 3, m = 0 }) {
  let b = `<circle cx="80" cy="80" r="72" fill="#fff" stroke="#111" stroke-width="3"/>`;
  for (let i = 1; i <= 12; i++) { const a = (i * 30 - 90) * Math.PI / 180; b += txt(80 + 57 * Math.cos(a), 85 + 57 * Math.sin(a), String(i), { size: 14, weight: 700 }); }
  for (let i = 0; i < 60; i++) { const a = (i * 6) * Math.PI / 180, r1 = i % 5 ? 68 : 64; b += `<line x1="${80 + r1 * Math.cos(a)}" y1="${80 + r1 * Math.sin(a)}" x2="${80 + 72 * Math.cos(a)}" y2="${80 + 72 * Math.sin(a)}" stroke="#111" stroke-width="${i % 5 ? 0.8 : 1.6}"/>`; }
  const ha = (((h % 12) + m / 60) * 30 - 90) * Math.PI / 180, ma = (m * 6 - 90) * Math.PI / 180;
  b += `<line x1="80" y1="80" x2="${80 + 34 * Math.cos(ha)}" y2="${80 + 34 * Math.sin(ha)}" stroke="#111" stroke-width="5" stroke-linecap="round"/>`;
  b += `<line x1="80" y1="80" x2="${80 + 54 * Math.cos(ma)}" y2="${80 + 54 * Math.sin(ma)}" stroke="#dc2626" stroke-width="3" stroke-linecap="round"/><circle cx="80" cy="80" r="4" fill="#111"/>`;
  return { svg: svg(160, 160, b), alt: `Clock showing ${h}:${String(m).padStart(2, "0")}` };
}
const SHAPE_PATHS = {
  circle: (x, y, s) => `<circle cx="${x + s / 2}" cy="${y + s / 2}" r="${s / 2 - 2}" fill="#bfdbfe" stroke="#111" stroke-width="2"/>`,
  square: (x, y, s) => `<rect x="${x + 4}" y="${y + 4}" width="${s - 8}" height="${s - 8}" fill="#fde68a" stroke="#111" stroke-width="2"/>`,
  rectangle: (x, y, s) => `<rect x="${x}" y="${y + s * 0.22}" width="${s}" height="${s * 0.56}" fill="#bbf7d0" stroke="#111" stroke-width="2"/>`,
  triangle: (x, y, s) => `<path d="M${x + s / 2} ${y + 2}L${x + s - 2} ${y + s - 4}H${x + 2}Z" fill="#fecaca" stroke="#111" stroke-width="2"/>`,
  oval: (x, y, s) => `<ellipse cx="${x + s / 2}" cy="${y + s / 2}" rx="${s / 2 - 2}" ry="${s / 3}" fill="#e9d5ff" stroke="#111" stroke-width="2"/>`,
  pentagon: (x, y, s) => poly(x, y, s, 5, "#fed7aa"), hexagon: (x, y, s) => poly(x, y, s, 6, "#a5f3fc"),
  rhombus: (x, y, s) => `<path d="M${x + s / 2} ${y + 2}L${x + s - 4} ${y + s / 2}L${x + s / 2} ${y + s - 2}L${x + 4} ${y + s / 2}Z" fill="#fbcfe8" stroke="#111" stroke-width="2"/>`,
  star: (x, y, s) => ICONS.star(x, y, s),
};
function poly(x, y, s, n, fill) { const pts = []; for (let i = 0; i < n; i++) { const a = (i * 2 * Math.PI) / n - Math.PI / 2; pts.push(`${x + s / 2 + (s / 2 - 3) * Math.cos(a)},${y + s / 2 + (s / 2 - 3) * Math.sin(a)}`); } return `<polygon points="${pts.join(" ")}" fill="${fill}" stroke="#111" stroke-width="2"/>`; }
function shapes({ list = ["circle", "square", "triangle", "rectangle"], letters = true }) {
  const s = 74, w = list.length * (s + 22) + 10;
  let b = list.map((k, i) => (SHAPE_PATHS[k] || SHAPE_PATHS.circle)(12 + i * (s + 22), 6, s) + (letters ? txt(12 + i * (s + 22) + s / 2, s + 28, `(${"abcdef"[i]})`, { weight: 700 }) : "")).join("");
  return { svg: svg(w, s + 36, b), alt: `Shapes: ${list.join(", ")}` };
}
function fraction({ n = 1, d = 4, kind = "circle" }) {
  let b = "";
  if (kind === "bar") { const w = 300 / d; for (let i = 0; i < d; i++) b += `<rect x="${10 + i * w}" y="10" width="${w}" height="50" fill="${i < n ? "#60a5fa" : "#fff"}" stroke="#111" stroke-width="1.6"/>`; return { svg: svg(320, 70, b), alt: `${n} of ${d} parts shaded` }; }
  const cx = 70, cy = 70, r = 60;
  for (let i = 0; i < d; i++) { const a1 = (i / d) * 2 * Math.PI - Math.PI / 2, a2 = ((i + 1) / d) * 2 * Math.PI - Math.PI / 2; b += `<path d="M${cx} ${cy}L${cx + r * Math.cos(a1)} ${cy + r * Math.sin(a1)}A${r} ${r} 0 ${d === 1 ? 1 : 0} 1 ${cx + r * Math.cos(a2)} ${cy + r * Math.sin(a2)}Z" fill="${i < n ? "#60a5fa" : "#fff"}" stroke="#111" stroke-width="1.6"/>`; }
  return { svg: svg(140, 140, b), alt: `${n} of ${d} parts shaded` };
}
function barGraph({ title = "Favourite fruits", labels = ["Apple", "Mango", "Banana", "Grapes"], values = [4, 7, 3, 5], unit = "students" }) {
  const max = Math.max(...values), top = Math.ceil(max / 2) * 2 + 2, H = 180, W = 80 + labels.length * 70;
  let b = txt(W / 2, 16, title, { weight: 700 });
  for (let v = 0; v <= top; v += top > 12 ? 2 : 1) { const y = 30 + H - (v / top) * H; b += `<line x1="50" y1="${y}" x2="${W - 10}" y2="${y}" stroke="#e2e8f0"/>` + txt(42, y + 4, String(v), { size: 11, anchor: "end" }); }
  b += `<line x1="50" y1="30" x2="50" y2="${30 + H}" stroke="#111"/><line x1="50" y1="${30 + H}" x2="${W - 10}" y2="${30 + H}" stroke="#111"/>`;
  labels.forEach((l, i) => { const h = (values[i] / top) * H, x = 70 + i * 70; b += `<rect x="${x}" y="${30 + H - h}" width="36" height="${h}" fill="#818cf8" stroke="#111"/>` + txt(x + 18, 48 + H, l, { size: 11 }); });
  b += `<text x="14" y="${30 + H / 2}" font-size="11" transform="rotate(-90 14 ${30 + H / 2})" text-anchor="middle">Number of ${esc(unit)}</text>`;
  return { svg: svg(W, H + 58, b), alt: `Bar graph: ${labels.map((l, i) => `${l} ${values[i]}`).join(", ")}` };
}
function gridArea({ w = 5, h = 3, cell = 26 }) {
  let b = "";
  for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) b += `<rect x="${10 + i * cell}" y="${10 + j * cell}" width="${cell}" height="${cell}" fill="#dbeafe" stroke="#1e3a8a" stroke-width="1"/>`;
  return { svg: svg(w * cell + 20, h * cell + 20, b), alt: `${w} by ${h} squares` };
}
function angle({ deg = 60, label = "?" }) {
  const r = 110, a = (deg * Math.PI) / 180, ox = 30, oy = 140;
  let b = `<line x1="${ox}" y1="${oy}" x2="${ox + r + 40}" y2="${oy}" stroke="#111" stroke-width="2"/><line x1="${ox}" y1="${oy}" x2="${ox + (r + 20) * Math.cos(a)}" y2="${oy - (r + 20) * Math.sin(a)}" stroke="#111" stroke-width="2"/>`;
  b += `<path d="M${ox + 36} ${oy}A36 36 0 ${deg > 180 ? 1 : 0} 0 ${ox + 36 * Math.cos(a)} ${oy - 36 * Math.sin(a)}" fill="none" stroke="#2563eb" stroke-width="2"/>` + txt(ox + 56 * Math.cos(a / 2), oy - 56 * Math.sin(a / 2) + 5, label, { weight: 700, fill: "#2563eb" });
  return { svg: svg(200, 160, b), alt: `Angle ${label}` };
}
function triangle({ angles = [50, 60, null], sides = null, names = ["A", "B", "C"] }) {
  const P = [[100, 18], [20, 160], [200, 160]];
  let b = `<polygon points="${P.map((p) => p.join(",")).join(" ")}" fill="#f1f5f9" stroke="#111" stroke-width="2"/>`;
  const off = [[0, -6], [-12, 14], [12, 14]];
  P.forEach((p, i) => (b += txt(p[0] + off[i][0], p[1] + off[i][1], names[i], { weight: 700 })));
  const inner = [[100, 52], [46, 150], [172, 150]];
  angles.forEach((v, i) => (b += txt(inner[i][0], inner[i][1], v == null ? "x" : `${v}°`, { size: 12, fill: v == null ? "#dc2626" : "#1d4ed8", weight: 700 })));
  if (sides) { const mid = [[52, 86, "end"], [110, 178, "middle"], [158, 86, "start"]]; sides.forEach((s, i) => s != null && (b += txt(mid[i][0], mid[i][1], s, { size: 12, anchor: mid[i][2] }))); }
  return { svg: svg(220, 186, b), alt: "Triangle" };
}
function rightTriangle({ a = "3 cm", b: bb = "4 cm", c = "?" }) {
  let b = `<polygon points="70,20 70,160 250,160" fill="#f1f5f9" stroke="#111" stroke-width="2"/><path d="M70 145h15v15" fill="none" stroke="#111"/>`;
  b += txt(62, 95, a, { anchor: "end", weight: 700 }) + txt(160, 180, bb, { weight: 700 }) + txt(172, 80, c, { weight: 700, fill: "#dc2626" });
  return { svg: svg(270, 190, b), alt: "Right-angled triangle" };
}
function circleR({ r = "7 cm" }) {
  return { svg: svg(170, 160, `<circle cx="80" cy="80" r="70" fill="#ecfeff" stroke="#111" stroke-width="2"/><circle cx="80" cy="80" r="3" fill="#111"/><line x1="80" y1="80" x2="150" y2="80" stroke="#111" stroke-width="1.6"/>${txt(115, 74, `r = ${r}`, { weight: 700 })}${txt(80, 98, "O", { size: 12 })}`), alt: `Circle of radius ${r}` };
}
function cuboid({ l = "8 cm", b: bb = "5 cm", h = "4 cm" }) {
  const s = `<g transform="translate(40,0)"><path d="M30 70h150v100H30z" fill="#fef3c7" stroke="#111" stroke-width="2"/><path d="M30 70l50-45h150l-50 45M180 170l50-45V25" fill="#fde68a" stroke="#111" stroke-width="2"/><path d="M30 170l50-45h150M80 125V25" fill="none" stroke="#111" stroke-dasharray="5 4"/>`;
  return { svg: svg(300, 200, s + txt(105, 190, l, { weight: 700 }) + txt(222, 158, bb, { weight: 700, anchor: "start" }) + txt(24, 124, h, { weight: 700, anchor: "end" }) + "</g>"), alt: "Cuboid" };
}
function cylinder({ r = "7 cm", h = "10 cm" }) {
  const s = `<ellipse cx="100" cy="30" rx="70" ry="18" fill="#e0f2fe" stroke="#111" stroke-width="2"/><path d="M30 30v120M170 30v120" stroke="#111" stroke-width="2"/><path d="M30 150a70 18 0 0 0 140 0" fill="none" stroke="#111" stroke-width="2"/><path d="M30 150a70 18 0 0 1 140 0" fill="none" stroke="#111" stroke-dasharray="5 4"/><line x1="100" y1="30" x2="170" y2="30" stroke="#111"/>`;
  return { svg: svg(260, 180, s + txt(135, 24, `r = ${r}`, { weight: 700, size: 12 }) + txt(178, 95, `h = ${h}`, { weight: 700, size: 12, anchor: "start" })), alt: "Cylinder" };
}
function coordGrid({ points = [{ x: 2, y: 3, label: "P" }], range = 5 }) {
  const u = 22, c = range * u + 20, W = 2 * c;
  let b = "";
  for (let i = -range; i <= range; i++) b += `<line x1="${c + i * u}" y1="20" x2="${c + i * u}" y2="${W - 20}" stroke="#e2e8f0"/><line x1="20" y1="${c + i * u}" x2="${W - 20}" y2="${c + i * u}" stroke="#e2e8f0"/>` + (i ? txt(c + i * u, c + 14, String(i), { size: 9 }) + txt(c - 8, c - i * u + 3, String(i), { size: 9, anchor: "end" }) : "");
  b += arrow(14, c, W - 8, c) + arrow(c, W - 14, c, 8) + txt(W - 10, c - 6, "X", { size: 11, weight: 700 }) + txt(c + 10, 14, "Y", { size: 11, weight: 700 }) + txt(c - 7, c + 13, "O", { size: 10 });
  points.forEach((p) => (b += `<circle cx="${c + p.x * u}" cy="${c - p.y * u}" r="4" fill="#dc2626"/>` + txt(c + p.x * u + 9, c - p.y * u - 6, p.label, { weight: 700, size: 12, anchor: "start" })));
  return { svg: svg(W, W, b), alt: "Coordinate grid" };
}
function coins({ values = [10, 5, 2, 1], symbol = "₹" }) {
  let b = values.map((v, i) => { const big = v >= 10, r = big ? 30 : 25, x = 40 + i * 74; return `<circle cx="${x}" cy="42" r="${r}" fill="${v >= 10 ? "#fde68a" : "#e5e7eb"}" stroke="#111" stroke-width="2"/><circle cx="${x}" cy="42" r="${r - 5}" fill="none" stroke="#111" stroke-dasharray="2 2"/>` + txt(x, 48, `${symbol}${v}`, { weight: 700, size: 15 }); }).join("");
  return { svg: svg(values.length * 74 + 10, 84, b), alt: `Coins: ${values.join(", ")}` };
}
function thermometer({ t = 37 }) {
  const top = 20, bot = 200, min = 30, max = 45, y = bot - ((t - min) / (max - min)) * (bot - top);
  let b = `<rect x="40" y="10" width="20" height="200" rx="10" fill="#fff" stroke="#111" stroke-width="2"/><circle cx="50" cy="222" r="16" fill="#ef4444" stroke="#111" stroke-width="2"/><rect x="45" y="${y}" width="10" height="${212 - y}" fill="#ef4444"/>`;
  for (let v = min; v <= max; v++) { const yy = bot - ((v - min) / (max - min)) * (bot - top); b += `<line x1="60" y1="${yy}" x2="${v % 5 ? 66 : 72}" y2="${yy}" stroke="#111"/>` + (v % 5 ? "" : txt(90, yy + 4, `${v}°C`, { size: 11 })); }
  return { svg: svg(120, 245, b), alt: `Thermometer reading ${t}°C` };
}

/* ------------------------------------------------------------------ labelled science / geography diagrams */
const LABELLED = {
  plant: {
    name: "Parts of a plant", labels: { A: "Flower", B: "Leaf", C: "Stem", D: "Root" },
    draw: () => svg(300, 310, `<rect x="20" y="230" width="260" height="75" fill="#f5e6c8"/><line x1="20" y1="230" x2="280" y2="230" stroke="#8b5a2b" stroke-width="3"/>` +
      `<path d="M150 230v28M150 240l-30 30M150 245l28 34M150 255l-14 40M150 236l-50 14M150 238l48 10M120 270l-18 14M178 279l14 14" stroke="#92400e" stroke-width="3" fill="none" stroke-linecap="round"/>` +
      `<line x1="150" y1="230" x2="150" y2="78" stroke="#15803d" stroke-width="7"/>` +
      `<path d="M150 180c-35-25-75-5-85 10 25 10 60 15 85-10z" fill="#4ade80" stroke="#111" stroke-width="1.4"/><path d="M150 140c35-25 75-5 85 10-25 10-60 15-85-10z" fill="#4ade80" stroke="#111" stroke-width="1.4"/><path d="M150 180l-70 6M150 140l70 6" stroke="#166534"/>` +
      [0, 72, 144, 216, 288].map((a) => `<ellipse cx="${150 + 17 * Math.cos((a * Math.PI) / 180)}" cy="${60 + 17 * Math.sin((a * Math.PI) / 180)}" rx="14" ry="14" fill="#f472b6" stroke="#111" stroke-width="1.3"/>`).join("") + `<circle cx="150" cy="60" r="10" fill="#fde047" stroke="#111"/>` +
      mark(165, 50, 240, 30, "A") + mark(210, 146, 250, 120, "B") + mark(150, 205, 230, 205, "C") + mark(150, 270, 230, 285, "D")),
  },
  flower: {
    name: "Parts of a flower", labels: { A: "Petal", B: "Stamen (anther)", C: "Pistil (stigma)", D: "Sepal" },
    draw: () => svg(320, 290, `<line x1="150" y1="285" x2="150" y2="200" stroke="#15803d" stroke-width="7"/>` +
      `<path d="M150 205c-30 0-55-15-65-35 25-5 50 5 65 30M150 205c30 0 55-15 65-35-25-5-50 5-65 30" fill="#86efac" stroke="#111" stroke-width="1.3"/>` +
      `<path d="M150 200c-60-10-95-70-80-130 30 20 60 70 80 130zM150 200c60-10 95-70 80-130-30 20-60 70-80 130z" fill="#f9a8d4" stroke="#111" stroke-width="1.4"/>` +
      `<path d="M140 200c-4-40-2-80 10-110 12 30 14 70 10 110z" fill="#fde68a" stroke="#111" stroke-width="1.3"/><ellipse cx="150" cy="88" rx="9" ry="6" fill="#f59e0b" stroke="#111"/>` +
      `<path d="M128 198l-22-80M172 198l22-80" stroke="#111" stroke-width="1.5"/><ellipse cx="105" cy="114" rx="6" ry="10" fill="#fbbf24" stroke="#111"/><ellipse cx="195" cy="114" rx="6" ry="10" fill="#fbbf24" stroke="#111"/>` +
      mark(88, 95, 30, 70, "A") + mark(195, 112, 255, 92, "B") + mark(150, 90, 230, 40, "C") + mark(96, 176, 36, 200, "D")),
  },
  animal_cell: {
    name: "Animal cell", labels: { A: "Cell membrane", B: "Nucleus", C: "Cytoplasm", D: "Mitochondrion" },
    draw: () => svg(340, 250, `<path d="M60 120c-10-60 60-100 130-90s120 50 110 100-40 90-120 90-110-40-120-100z" fill="#fef9c3" stroke="#111" stroke-width="2.5"/>` +
      `<circle cx="170" cy="120" r="36" fill="#c4b5fd" stroke="#111" stroke-width="1.8"/><circle cx="178" cy="114" r="10" fill="#7c3aed"/>` +
      `<ellipse cx="100" cy="160" rx="20" ry="10" fill="#fdba74" stroke="#111" transform="rotate(-20 100 160)"/><path d="M86 162c5-8 8 6 13-2s8 6 13-2" fill="none" stroke="#111" transform="rotate(-20 100 160)"/>` +
      `<ellipse cx="240" cy="90" rx="18" ry="9" fill="#fdba74" stroke="#111" transform="rotate(25 240 90)"/>` +
      [[110, 80], [230, 160], [130, 195], [250, 130], [95, 120], [205, 70]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.2" fill="#a16207"/>`).join("") +
      mark(77, 70, 22, 40, "A") + mark(170, 130, 250, 222, "B") + mark(225, 175, 300, 210, "C") + mark(110, 158, 40, 212, "D")),
  },
  plant_cell: {
    name: "Plant cell", labels: { A: "Cell wall", B: "Chloroplast", C: "Vacuole", D: "Nucleus" },
    draw: () => svg(340, 250, `<rect x="60" y="25" width="220" height="200" rx="14" fill="#dcfce7" stroke="#111" stroke-width="4"/><rect x="68" y="33" width="204" height="184" rx="10" fill="#f0fdf4" stroke="#111" stroke-width="1.2"/>` +
      `<rect x="120" y="70" width="110" height="110" rx="30" fill="#e0f2fe" stroke="#111" stroke-width="1.5"/><circle cx="95" cy="70" r="20" fill="#c4b5fd" stroke="#111" stroke-width="1.5"/><circle cx="99" cy="66" r="6" fill="#7c3aed"/>` +
      [[90, 150], [95, 195], [250, 60], [255, 200], [175, 205]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="13" ry="7" fill="#22c55e" stroke="#111"/>`).join("") +
      mark(278, 110, 310, 110, "A") + mark(90, 150, 30, 160, "B") + mark(175, 125, 300, 160, "C") + mark(88, 60, 30, 40, "D")),
  },
  leaf: {
    name: "Parts of a leaf", labels: { A: "Lamina (leaf blade)", B: "Midrib", C: "Vein", D: "Petiole" },
    draw: () => svg(320, 230, `<path d="M40 115C90 20 220 15 290 115 220 215 90 210 40 115z" fill="#86efac" stroke="#111" stroke-width="2"/><path d="M5 115h285" stroke="#166534" stroke-width="3"/>` +
      [80, 120, 160, 200, 240].map((x) => `<path d="M${x} 115l30-${45 - (x - 80) / 8}M${x} 115l30 ${45 - (x - 80) / 8}" stroke="#166534" stroke-width="1.4"/>`).join("") +
      mark(200, 60, 240, 22, "A") + mark(230, 115, 290, 170, "B") + mark(140, 90, 120, 25, "C") + mark(20, 115, 20, 175, "D")),
  },
  insect: {
    name: "Body of an insect", labels: { A: "Head", B: "Thorax", C: "Abdomen", D: "Antenna" },
    draw: () => svg(340, 200, `<circle cx="80" cy="100" r="22" fill="#fcd34d" stroke="#111" stroke-width="1.8"/><ellipse cx="135" cy="100" rx="32" ry="24" fill="#fbbf24" stroke="#111" stroke-width="1.8"/><ellipse cx="225" cy="100" rx="60" ry="30" fill="#f59e0b" stroke="#111" stroke-width="1.8"/>` +
      [190, 215, 240, 265].map((x) => `<path d="M${x} 74c6 18 6 34 0 52" fill="none" stroke="#111"/>`).join("") +
      [115, 135, 155].map((x) => `<path d="M${x} 120l-12 40M${x} 80l-12-40" stroke="#111" stroke-width="2" fill="none"/>`).join("") +
      `<path d="M70 82c-15-30-30-40-45-45M78 79c-5-30-12-45-22-55" stroke="#111" stroke-width="1.8" fill="none"/><circle cx="72" cy="96" r="3" fill="#111"/>` +
      mark(80, 112, 60, 175, "A") + mark(135, 100, 150, 175, "B") + mark(250, 105, 300, 160, "C") + mark(48, 52, 36, 22, "D")),
  },
  water_cycle: {
    name: "Water cycle", labels: { A: "Evaporation", B: "Condensation", C: "Precipitation", D: "Collection" },
    draw: () => svg(380, 260, `<circle cx="340" cy="40" r="24" fill="#fde047" stroke="#111"/><path d="M0 200 Q95 185 190 200 T380 200 V260 H0z" fill="#93c5fd" stroke="#111"/><path d="M200 200 L260 110 L330 200z" fill="#a3a3a3" stroke="#111"/>` +
      `<path d="M120 60c-20 0-25-25 0-28 5-18 40-18 45 2 25-6 35 20 15 26z" fill="#f1f5f9" stroke="#111" stroke-width="1.6"/>` +
      arrow(70, 190, 100, 80, "#2563eb") + arrow(95, 190, 125, 80, "#2563eb") +
      [215, 235, 255].map((x) => `<line x1="${x}" y1="70" x2="${x - 8}" y2="100" stroke="#2563eb" stroke-width="2"/>`).join("") + `<path d="M190 52c-16 0-20-20 0-22 4-15 32-15 36 2 20-5 28 16 12 20z" fill="#94a3b8" stroke="#111"/>` +
      arrow(270, 170, 200, 195, "#1d4ed8") +
      mark(85, 140, 25, 120, "A") + mark(150, 45, 150, 15, "B") + mark(235, 85, 300, 95, "C") + mark(150, 225, 90, 245, "D")),
  },
  circuit: {
    name: "Simple electric circuit", labels: { A: "Cell", B: "Switch", C: "Bulb", D: "Connecting wire" },
    draw: () => svg(320, 220, `<path d="M60 40H140M180 40H260V180H200M140 180H60V40" fill="none" stroke="#111" stroke-width="2.5"/>` +
      `<line x1="140" y1="22" x2="140" y2="58" stroke="#111" stroke-width="3"/><line x1="152" y1="30" x2="152" y2="50" stroke="#111" stroke-width="6"/><line x1="152" y1="40" x2="180" y2="40" stroke="#111" stroke-width="2.5"/>${txt(132, 18, "+", { size: 14, weight: 700 })}` +
      `<circle cx="140" cy="180" r="4" fill="#111"/><circle cx="200" cy="180" r="4" fill="#111"/><line x1="140" y1="180" x2="192" y2="160" stroke="#111" stroke-width="2.5"/>` +
      `<circle cx="60" cy="110" r="22" fill="#fef9c3" stroke="#111" stroke-width="2"/><path d="M45 95l30 30M75 95l-30 30" stroke="#111" stroke-width="1.8"/>` +
      mark(146, 30, 200, 15, "A") + mark(170, 170, 170, 205, "B") + mark(46, 124, 34, 172, "C") + mark(260, 110, 290, 110, "D")),
  },
  food_chain: {
    name: "A food chain", labels: { A: "Grass (producer)", B: "Grasshopper (primary consumer)", C: "Frog (secondary consumer)", D: "Snake (tertiary consumer)" },
    draw: () => svg(420, 110, ["Grass", "Grasshopper", "Frog", "Snake"].map((n, i) => `<rect x="${8 + i * 104}" y="30" width="86" height="44" rx="8" fill="${["#bbf7d0", "#fef08a", "#bae6fd", "#fecaca"][i]}" stroke="#111" stroke-width="1.5"/>` + txt(51 + i * 104, 57, n, { size: 12, weight: 700 }) + txt(51 + i * 104, 98, `(${"ABCD"[i]})`, { weight: 700 }) + (i < 3 ? arrow(95 + i * 104, 52, 111 + i * 104, 52) : "")).join("")),
  },
  earth_layers: {
    name: "Layers of the Earth", labels: { A: "Crust", B: "Mantle", C: "Outer core", D: "Inner core" },
    draw: () => svg(340, 200, `<path d="M20 190A150 150 0 0 1 320 190z" fill="#a16207" stroke="#111" stroke-width="2"/><path d="M30 190A140 140 0 0 1 310 190z" fill="#f97316" stroke="#111"/><path d="M90 190A80 80 0 0 1 250 190z" fill="#facc15" stroke="#111"/><path d="M130 190A40 40 0 0 1 210 190z" fill="#fef3c7" stroke="#111"/>` +
      mark(60, 105, 20, 40, "A") + mark(80, 160, 20, 130, "B") + mark(110, 160, 140, 30, "C") + mark(170, 172, 260, 30, "D")),
  },
  convex_lens: {
    name: "Image formation by a convex lens", labels: { A: "Object", B: "Convex lens", C: "Principal focus (F)", D: "Image (real and inverted)" },
    draw: () => svg(420, 220, `<line x1="10" y1="110" x2="410" y2="110" stroke="#111" stroke-dasharray="6 4"/><path d="M210 30c20 30 20 130 0 160-20-30-20-130 0-160z" fill="#e0f2fe" stroke="#111" stroke-width="2"/>` +
      arrow(80, 110, 80, 60, "#16a34a") + `<line x1="80" y1="60" x2="210" y2="60" stroke="#dc2626" stroke-width="1.5"/><line x1="210" y1="60" x2="345" y2="152" stroke="#dc2626" stroke-width="1.5"/><line x1="80" y1="60" x2="345" y2="152" stroke="#dc2626" stroke-width="1.5"/>` +
      arrow(345, 110, 345, 152, "#7c3aed") + `<circle cx="290" cy="110" r="3" fill="#111"/>${txt(290, 128, "F", { size: 12, weight: 700 })}<circle cx="130" cy="110" r="3" fill="#111"/>${txt(130, 128, "F", { size: 12, weight: 700 })}` +
      mark(80, 80, 40, 40, "A") + mark(222, 160, 250, 200, "B") + mark(290, 110, 300, 60, "C") + mark(345, 140, 385, 180, "D")),
  },
  magnet: {
    name: "Bar magnet and field lines", labels: { A: "North pole", B: "South pole", C: "Magnetic field line" },
    draw: () => svg(360, 220, [26, 48, 70].map((d) => `<path d="M112 100C${112 - d} ${100 - 1.33 * d} ${248 + d} ${100 - 1.33 * d} 248 100" fill="none" stroke="#111"/><path d="M112 120C${112 - d} ${120 + 1.33 * d} ${248 + d} ${120 + 1.33 * d} 248 120" fill="none" stroke="#111"/>`).join("") +
      [26, 48, 70].map((d) => arrow(176, 100 - d, 184, 100 - d) + arrow(176, 120 + d, 184, 120 + d)).join("") +
      `<rect x="110" y="95" width="70" height="30" fill="#ef4444" stroke="#111" stroke-width="2"/><rect x="180" y="95" width="70" height="30" fill="#3b82f6" stroke="#111" stroke-width="2"/>${txt(145, 116, "N", { size: 16, weight: 700, fill: "#fff" })}${txt(215, 116, "S", { size: 16, weight: 700, fill: "#fff" })}` +
      mark(110, 110, 50, 110, "A") + mark(250, 110, 300, 110, "B") + mark(220, 34, 290, 20, "C")),
  },
  butterfly_life_cycle: {
    name: "Life cycle of a butterfly", labels: { A: "Egg", B: "Larva (caterpillar)", C: "Pupa", D: "Adult butterfly" },
    draw: () => svg(340, 300, arrow(190, 55, 265, 110) + arrow(275, 190, 200, 250) + arrow(140, 250, 70, 190) + arrow(65, 110, 140, 55) +
      `<ellipse cx="165" cy="45" rx="30" ry="14" fill="#86efac" stroke="#111"/>` + [150, 162, 174].map((x) => `<circle cx="${x}" cy="44" r="4" fill="#fef3c7" stroke="#111"/>`).join("") +
      [0, 1, 2, 3, 4].map((i) => `<circle cx="${260 + i * 11}" cy="${150}" r="7" fill="#a3e635" stroke="#111"/>`).join("") +
      `<path d="M170 255c-14 0-18-30 0-40 18 10 14 40 0 40z" fill="#d6d3d1" stroke="#111" stroke-width="1.5"/>` +
      `<path d="M60 150c-30-30-40 10-5 5-30 25 5 30 5 0zM60 150c30-30 40 10 5 5 30 25-5 30-5 0z" fill="#fb923c" stroke="#111" stroke-width="1.3"/><line x1="60" y1="135" x2="60" y2="168" stroke="#111" stroke-width="3"/>` +
      mark(178, 44, 230, 20, "A") + mark(300, 150, 312, 100, "B") + mark(180, 240, 240, 285, "C") + mark(40, 145, 20, 210, "D")),
  },
  states_of_matter: {
    name: "Arrangement of particles", labels: { A: "Solid", B: "Liquid", C: "Gas" },
    draw: () => {
      let b = "";
      [0, 1, 2].forEach((k) => {
        const x0 = 10 + k * 120; b += `<rect x="${x0}" y="10" width="100" height="100" fill="#fff" stroke="#111" stroke-width="2"/>`;
        if (k === 0) for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) b += `<circle cx="${x0 + 14 + i * 18}" cy="${24 + j * 18}" r="7.5" fill="#60a5fa" stroke="#111"/>`;
        if (k === 1) [[18, 60], [36, 70], [56, 62], [76, 72], [24, 82], [44, 90], [64, 86], [84, 92], [16, 100], [34, 100], [54, 102], [74, 100], [90, 76], [48, 76]].forEach(([x, y]) => (b += `<circle cx="${x0 + x}" cy="${y}" r="7.5" fill="#60a5fa" stroke="#111"/>`));
        if (k === 2) [[20, 25], [70, 30], [45, 60], [85, 80], [25, 92], [60, 98]].forEach(([x, y]) => (b += `<circle cx="${x0 + x}" cy="${y}" r="7.5" fill="#60a5fa" stroke="#111"/>`));
        b += txt(x0 + 50, 132, `(${"ABC"[k]})`, { weight: 700 });
      });
      return svg(360, 142, b);
    },
  },
  human_teeth: null,
};
delete LABELLED.human_teeth;

/* ------------------------------------------------------------------ catalogue */
export const DIAGRAM_LIBRARY = [
  { id: "objects", name: "Count the objects", group: "Pictures (KG & primary)", params: { icon: "apple", n: 5 } },
  { id: "twoGroups", name: "Compare two groups", group: "Pictures (KG & primary)", params: { icon: "star", a: 3, b: 6 } },
  { id: "shapes", name: "Shapes row", group: "Pictures (KG & primary)", params: { list: ["circle", "triangle", "square", "rectangle"] } },
  { id: "clock", name: "Clock face", group: "Pictures (KG & primary)", params: { h: 4, m: 30 } },
  { id: "coins", name: "Coins and notes", group: "Pictures (KG & primary)", params: { values: [10, 5, 2, 1] } },
  { id: "numberLine", name: "Number line", group: "Mathematics", params: { from: 0, to: 10, step: 1, blanks: [3, 7] } },
  { id: "fraction", name: "Fraction (shaded parts)", group: "Mathematics", params: { n: 3, d: 8, kind: "circle" } },
  { id: "barGraph", name: "Bar graph", group: "Mathematics", params: { title: "Favourite fruits", labels: ["Apple", "Mango", "Banana", "Grapes"], values: [4, 7, 3, 5], unit: "students" } },
  { id: "gridArea", name: "Area on squared grid", group: "Mathematics", params: { w: 6, h: 4 } },
  { id: "angle", name: "Angle", group: "Mathematics", params: { deg: 65, label: "x" } },
  { id: "triangle", name: "Triangle with angles", group: "Mathematics", params: { angles: [55, 65, null] } },
  { id: "rightTriangle", name: "Right-angled triangle", group: "Mathematics", params: { a: "3 cm", b: "4 cm", c: "?" } },
  { id: "circleR", name: "Circle with radius", group: "Mathematics", params: { r: "7 cm" } },
  { id: "cuboid", name: "Cuboid", group: "Mathematics", params: { l: "8 cm", b: "5 cm", h: "4 cm" } },
  { id: "cylinder", name: "Cylinder", group: "Mathematics", params: { r: "7 cm", h: "10 cm" } },
  { id: "coordGrid", name: "Coordinate grid", group: "Mathematics", params: { points: [{ x: 3, y: 2, label: "A" }, { x: -2, y: 4, label: "B" }] } },
  { id: "thermometer", name: "Thermometer", group: "Science", params: { t: 37 } },
  ...Object.entries(LABELLED).map(([id, d]) => ({ id, name: d.name, group: "Labelled diagrams (science)", params: {}, labels: d.labels })),
];
const BUILDERS = { objects, twoGroups, numberLine, clock, shapes, fraction, barGraph, gridArea, angle, triangle, rightTriangle, circleR, cuboid, cylinder, coordGrid, coins, thermometer };

/** Render a library diagram. Returns { svg, alt, labels? }. */
export function drawDiagram(id, params = {}) {
  if (LABELLED[id]) return { svg: LABELLED[id].draw(params), alt: LABELLED[id].name, labels: LABELLED[id].labels, name: LABELLED[id].name };
  const f = BUILDERS[id];
  if (!f) return null;
  return f(params || {});
}
export const LABELLED_IDS = Object.keys(LABELLED);
export const labelledInfo = (id) => LABELLED[id] && { name: LABELLED[id].name, labels: LABELLED[id].labels };
