// Edition 10 · The document model, ported from the Developer Kit (engine/src/docs/).
// Every answer, report, receipt, voucher, circular, certificate and list becomes ONE
// structured "document spec"; the on-screen view, the print view (HTML), the PDF, the
// Excel workbook and the CSV are all rendered from it — so the screen, the paper and
// the spreadsheet agree to the rupee. Same contract as the kit; adapted to the product's
// run rows (cc_run + answer_json/answer_json2 + cc_preview), school settings and SQLite.
// Download links are signed (HMAC-SHA256 over "id.format.exp", 24 h) so they open in a
// new tab, on a phone or in an email without the API session — and cannot be altered.
import * as __lxCrypto from "node:crypto";
import { createHash, createHmac, timingSafeEqual } from "crypto";
import { get, run } from "./db.js";

/* ── formatting: one place decides how money, dates, percentages and words look ── */
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const sha256 = (s) => createHash("sha256").update(typeof s === "string" ? s : JSON.stringify(s)).digest("hex");

/** Indian digit grouping: 1234567 → "12,34,567". */
export function groupIN(n) {
  const neg = n < 0; const s = String(Math.abs(Math.trunc(n)));
  const last3 = s.slice(-3); const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return (neg ? "−" : "") + (rest ? rest + "," + last3 : last3);
}
/** Paise → "₹12,34,567" (".50" when there are paise). */
export function money(paise, { symbol = "₹", decimals = "auto" } = {}) {
  if (paise == null || Number.isNaN(paise)) return "—";
  const neg = paise < 0; const p = Math.abs(Math.round(paise)); const r = Math.floor(p / 100), ps = p % 100;
  const frac = decimals === 2 || (decimals === "auto" && ps) ? "." + String(ps).padStart(2, "0") : "";
  return (neg ? "−" : "") + symbol + groupIN(r) + frac;
}
export const isoDate = (iso) => typeof iso === "string" && /^\d{4}-\d{2}-\d{2}/.test(iso);
/** "2026-11-17" → "17 Nov 2026". */
export function dateText(iso) { if (!isoDate(iso)) return String(iso ?? "—"); const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return `${d} ${MON[m - 1]} ${y}`; }
/** ISO timestamp → "17 Nov 2026, 10:20 am IST". */
export function stampText(iso) {
  if (!iso) return "—";
  const d = new Date(String(iso).replace(" ", "T") + (String(iso).includes("Z") || /:\d\d$/.test(String(iso)) ? "" : "Z"));
  if (Number.isNaN(d.getTime())) return String(iso);
  const ist = new Date(d.getTime() + 330 * 60000);
  const h = ist.getUTCHours(), mm = String(ist.getUTCMinutes()).padStart(2, "0");
  const ampm = h < 12 ? "am" : "pm", h12 = h % 12 === 0 ? 12 : h % 12;
  return `${ist.getUTCDate()} ${MON[ist.getUTCMonth()]} ${ist.getUTCFullYear()}, ${h12}:${mm} ${ampm} IST`;
}

/* ── amount in words (Indian system: thousand, lakh, crore) ── */
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const two = (n) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? "-" + ONES[n % 10] : ""));
const three = (n) => [n >= 100 ? ONES[Math.floor(n / 100)] + " Hundred" : "", n % 100 ? two(n % 100) : ""].filter(Boolean).join(" ");
export function numberWords(n) {
  n = Math.floor(Math.abs(n)); if (!n) return "Zero";
  const crore = Math.floor(n / 1e7), lakh = Math.floor(n / 1e5) % 100, thou = Math.floor(n / 1000) % 100, rest = n % 1000;
  return [crore ? numberWords(crore) + " Crore" : "", lakh ? two(lakh) + " Lakh" : "", thou ? two(thou) + " Thousand" : "", rest ? three(rest) : ""].filter(Boolean).join(" ");
}
/** 255050 paise → "Rupees Two Thousand Five Hundred Fifty and Fifty Paise Only". */
export function amountWords(paise, { currency = "Rupees", sub = "Paise" } = {}) {
  const p = Math.abs(Math.round(paise ?? 0)); const r = Math.floor(p / 100), ps = p % 100;
  return `${currency} ${numberWords(r)}${ps ? ` and ${two(ps)} ${sub}` : ""} Only`;
}

/* ── typed cells: column types text · money (paise) · int · number · pct · date (ISO) ── */
export const EMPTY = (v) => v == null || v === "" || v === "—" || v === "-";
const MONEY_RE = /^([−-])?\s?₹\s?([\d,]+)(?:\.(\d{1,2}))?$/;
const DMY_RE = /^(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (\d{4})$/;
/** Read a display value ("₹12,500", "26%", "3 Nov 2026", 14) into { type, value }. */
export function parseCell(v) {
  if (EMPTY(v)) return { type: null, value: null };
  if (typeof v === "number") return { type: Number.isInteger(v) ? "int" : "number", value: v };
  if (typeof v === "boolean") return { type: "text", value: v ? "yes" : "no" };
  const s = String(v).trim(); let m;
  if ((m = s.match(MONEY_RE))) return { type: "money", value: (m[1] ? -1 : 1) * (Number(m[2].replace(/,/g, "")) * 100 + Number((m[3] ?? "").padEnd(2, "0") || 0)) };
  if ((m = s.match(/^(-?\d+(?:\.\d+)?)\s?%$/))) return { type: "pct", value: Number(m[1]) };
  if (/^-?\d+$/.test(s) && s.length < 13 && !/^0\d/.test(s)) return { type: "int", value: Number(s) };
  if (/^-?\d+\.\d+$/.test(s)) return { type: "number", value: Number(s) };
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { type: "date", value: s };
  if ((m = s.match(DMY_RE))) return { type: "date", value: `${m[3]}-${String(MON.indexOf(m[2]) + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}` };
  return { type: "text", value: s };
}
/** Format a raw typed value for people. */
export function fmt(value, type, { pdf = false } = {}) {
  if (value == null || value === "") return type === "text" || !type ? "" : "—";
  switch (type) {
    case "money": return money(value, { symbol: pdf ? "Rs. " : "₹" });
    case "int": return groupIN(value);
    case "number": return Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case "pct": return `${Number(value).toLocaleString("en-IN", { maximumFractionDigits: 1 })}%`;
    case "date": return dateText(value);
    default: return String(value);
  }
}
export const RIGHT = new Set(["money", "int", "number", "pct"]);
export const label = (k) => String(k).replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/* ── typed tables: build typed columns + raw rows from a display table ── */
const SUMMABLE = /^(receipts?|count|students|seats|enquiries|books|present|absent|qty|quantity|copies|issued|cards|vouchers|families|recipients|days_over|bnr main|bnr north|total_students|admissions|amount|due|fine|collected|cash|upi|cheque|online|income|expense|net|paid|balance)$/i;
export function typedTable(rows, columns) {
  const cols = (columns ?? Object.keys(rows[0] ?? {})).filter((c) => c !== "id" && !String(c).startsWith("_"));
  const parsed = rows.map((r) => Object.fromEntries(cols.map((c) => [c, parseCell(r[c])])));
  const out = cols.map((c) => {
    const types = new Set(parsed.map((p) => p[c].type).filter(Boolean));
    let type = types.size === 1 ? [...types][0] : types.size === 2 && types.has("int") && types.has("number") ? "number" : "text";
    if (/^(roll|adm_no|phone|mobile|period|year|class|section|code|no|number|voucher|receipt)$/i.test(c) && ["int", "number"].includes(type)) type = "text";
    return { key: c, label: label(c), type };
  });
  const data = rows.map((r, i) => Object.fromEntries(out.map((col) => [col.key, col.type === "text" ? (EMPTY(r[col.key]) ? "" : String(r[col.key])) : parsed[i][col.key].value])));
  return { columns: out, rows: data };
}
export function totalsFor(columns, rows, { force = [] } = {}) {
  if (rows.length < 2 && !force.length) return null;
  const t = {}; let any = false;
  for (const c of columns) if (c.type === "money" || force.includes(c.key) || (c.type === "int" && SUMMABLE.test(c.key))) { t[c.key] = rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0); any = true; }
  return any ? t : null;
}
export const table = (rows, columns, extra = {}) => { const t = typedTable(rows, columns); const totals = extra.totals === false ? null : totalsFor(t.columns, t.rows); return { type: "table", ...t, ...extra, totals }; };

/* ── the school letterhead, from the product's own settings ── */
export function schoolOf() {
  const s = (k) => get("SELECT value v FROM settings WHERE key=?", [`school.${k}`])?.v ?? null;
  const name = s("name") || "LearnX School";
  return {
    key: "learnx", name,
    lines: [s("address") || "—", [s("affiliation_no") ? `Affiliation No. ${s("affiliation_no")}` : null, s("email"), s("phone")].filter(Boolean).join(" · ")].filter(Boolean),
    theme: "#0F1E45", accent: "#E8833A", currency: "INR", tz: "Asia/Kolkata",
  };
}
const statusOf = (run) => (run.status === "UNDONE" ? "VOID" : run.status === "SUCCEEDED" || run.status === "ANSWERED" ? "FINAL" : ["CANCELLED", "EXPIRED", "FAILED"].includes(run.status) ? "VOID" : "DRAFT");
const slug = (s) => String(s ?? "document").replace(/[^\w.-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
const fmtAny = (k, v) => v == null || v === "" ? "—" : k.endsWith("_paise") ? money(v) : Array.isArray(v) ? v.join(", ") : typeof v === "object" ? (v.label ?? JSON.stringify(v)) : /date$/.test(k) && /^\d{4}-/.test(v) ? dateText(v) : String(v);

/** The spec for any product run: a READ answer (answer_json/answer_json2), or the preview/result of a write. */
export function specFromRun(runRow, ctx = {}) {
  const school = ctx.school ?? schoolOf();
  const proofHead = ctx.proofHead ?? null;
  const base = {
    v: 1, school, status: statusOf(runRow), date: String(runRow.started_at ?? "").slice(0, 10),
    provenance: {
      run_no: runRow.run_no, command: runRow.function_name, requested_by: ctx.nameOf ?? runRow.user_name ?? null, channel: "api",
      utterance: runRow.utterance ?? "", generated_at: runRow.started_at ?? null,
      source: null, as_of: null, proof: proofHead ? { ok: true, events: null, head: proofHead } : null,
      approvals: ctx.approvals ?? [],
    },
  };
  let s = runRow.answer_json || runRow.answer_json2 ? fromAnswer(runRow, ctx) : fromWrite(runRow, ctx);
  if (!s) return null;
  s = { ...base, ...s, provenance: { ...base.provenance, ...(s.provenance ?? {}) } };
  s.filename ??= slug(`${s.number ?? runRow.run_no}-${s.title}`);
  return s;
}

/* ── answers (READ runs): the product answer card shape ── */
/** Product card rows carry rupees as plain numbers; money-looking columns become paise so the
 * PDF, Excel, CSV and screen all format them identically (the kit's money type). */
const MONEY_KEY = /^(amount|due|dues|total|balance|fee|fees|collected|cash|upi|cheque|online|income|expense|net|paid|fine|outstanding|average|value|share_paise)$/i;
function moneyify(rows) {
  if (!rows.length || typeof rows[0] !== "object") return rows;
  const keys = Object.keys(rows[0]).filter((k) => MONEY_KEY.test(k) && rows.every((r) => r[k] == null || r[k] === "" || (typeof r[k] === "number" && Number.isFinite(r[k])) || /^-?[\d,]+(\.\d+)?$/.test(String(r[k]))));
  if (!keys.length) return rows;
  return rows.map((r) => { const out = { ...r }; for (const k of keys) if (out[k] !== "" && out[k] != null && !String(out[k]).startsWith("₹")) out[k] = Math.round(Number(String(out[k]).replace(/,/g, "")) * 100); return out; });
}
function fromAnswer(runRow, ctx) {
  const a = JSON.parse(runRow.answer_json || runRow.answer_json2 || "null");
  if (!a) return null;
  if (a.spec) return a.spec; // reports built natively as documents (cc-reports)
  // two card shapes reach the vault: the product card (kind "answer_card", headline is the
  // display string, unit the label, table rows are arrays) and the kit card (headline {label, display})
  const product = a.kind === "answer_card";
  const h = product ? { label: a.unit ?? null, display: String(a.headline ?? "") } : (a.headline ?? {});
  if (a.kind === "BRIEFING") return { kind: "report", title: h.label || "Today at a glance", subtitle: h.display ?? "", kpis: (a.tiles ?? []).map((t) => ({ label: t.label, value: String(t.value ?? ""), sub: t.sub ?? null })), sections: a.needs?.length ? [{ type: "list", title: "Needs you today", items: a.needs.map((n) => n.text ?? String(n)) }] : [] };
  const sections = [];
  if (a.table) {
    const t = a.table;
    let rows = Array.isArray(t) ? t : t.rows || [];
    let cols = Array.isArray(t) ? null : t.columns || null;
    if (product && Array.isArray(rows[0]) && cols?.length) rows = rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]]))), (cols = null);
    rows = moneyify(rows); // bare rupee numbers → paise, so every view shows ₹ the same way
    if (rows.length) {
      const useCols = cols ?? Object.keys(rows[0]);
      if (useCols.length === 2 && ["field", "check"].includes(useCols[0])) sections.push({ type: "fields", items: rows.map((r) => [r[useCols[0]], r[useCols[1]]]) });
      else sections.push(table(rows, useCols, { title: a.kind === "CAPABILITIES" ? "Commands" : null }));
    }
  }
  if (!sections.length && (h.display ?? "") !== "") sections.push({ type: "fields", items: [[h.label ?? "Answer", String(h.display)], ...(a.dues_total ? [["Dues total", String(a.dues_total)]] : [])] });
  const by = a.breakdown?.by_campus;
  if (by?.length > 1) sections.push({ type: "table", title: "By campus", columns: [{ key: "campus", label: "Campus", type: "text" }, { key: "amount", label: "Amount", type: "money" }], rows: by.map((x) => ({ campus: x.campus, amount: x.paise })), totals: { amount: by.reduce((s2, x) => s2 + x.paise, 0) } });
  const f = a.lineage?.filters ?? {};
  const meta = [f.from && ["Period", f.from === f.to ? dateText(f.from) : `${dateText(f.from)} – ${dateText(f.to)}`], f.campuses && ["Campus", [].concat(f.campuses).join(", ")], a.receipts != null && ["Records", String(a.receipts)]].filter(Boolean);
  const notes = [...(a.notes ? [].concat(a.notes) : []), a.parity ? `Parity check: ${a.parity.report} total ${a.parity.total} — equal.` : null].filter(Boolean);
  return { kind: a.kind === "REPORT" ? "report" : sections[0]?.type === "fields" ? "record" : "report", title: h.label ?? runRow.function_name, subtitle: h.display ?? "", kpis: [], meta, sections, notes };
}

/* ── writes: the document a person expects from the work ── */
function previewOf(runRow) {
  const pv = get("SELECT * FROM cc_preview WHERE run_id=? ORDER BY version DESC LIMIT 1", [runRow.id]);
  if (!pv) return null;
  return { model: JSON.parse(pv.model_json || "{}"), checks: JSON.parse(pv.checks_json || "{}"), fields: JSON.parse(pv.field_sources_json || "[]"), version: pv.version };
}
function resultOf(runRow) {
  const e = get("SELECT response_json FROM cc_execution WHERE run_id=? ORDER BY id DESC LIMIT 1", [runRow.id]);
  if (!e) return {};
  try { return JSON.parse(e.response_json || "{}"); } catch { return {}; }
}
function recordLabel(runRow) {
  const resp = resultOf(runRow);
  const results = resp.results || (Array.isArray(resp) ? resp : []);
  const r0 = results[0]?.response ?? resp.response ?? resp;
  return r0?.receipt_no || r0?.voucher_no || r0?.document || r0?.doc_no || r0?.register || null;
}
function fromWrite(runRow, ctx) {
  const p = previewOf(runRow); if (!p) return null;
  const m = p.model ?? {};
  const no = recordLabel(runRow);
  const preparer = ctx.nameOf ?? runRow.user_name ?? null;
  const args = m.args ?? m;
  // the product's expense/circular/register previews carry flat args; classify by command
  const fn = runRow.function_name;
  if (fn === "create_expense" || fn === "create_voucher") {
    const amountPaise = Math.round(Number(args.amount ?? m.amount ?? 0) * 100);
    return {
      kind: "voucher", title: "PAYMENT VOUCHER", subtitle: `Expense · ${args.head_label || args.head || ""}`.trim(), number: no ?? "Assigned on approval", date: args.date,
      meta: [["Paid to", args.party ?? m.party ?? "—"], ["Expense head", args.head_label ?? args.head ?? "—"], ["Paid from", args.account_label ?? args.account ?? "—"], ["Mode", (args.mode ?? m.mode ?? "—").toUpperCase()], ["Campus", args.campus_label ?? "—"]],
      sections: [
        { type: "table", columns: [{ key: "particulars", label: "Particulars", type: "text" }, { key: "head", label: "Head of account", type: "text" }, { key: "amount", label: "Amount", type: "money" }], rows: [{ particulars: args.narration || args.head_label || args.head || "—", head: args.head_label ?? args.head ?? "—", amount: amountPaise }], totals: { amount: amountPaise } },
        { type: "amount", paise: amountPaise, words: amountWords(amountPaise) },
      ],
      notes: (p.checks?.effects ?? []).map((x) => `Ledger: ${x}`).slice(0, 4),
      signatures: [{ label: "Prepared by", name: preparer }, { label: "Approved by", name: ctx.approver ?? "" }, { label: "Receiver’s signature", name: args.party ?? m.party ?? "" }],
    };
  }
  if (fn === "update_transaction") {
    const before = m.before ?? {};
    const oldPaise = Math.round(Number(before.amount ?? 0) * 100);
    const newPaise = Math.round(Number(args.amount ?? m.amount ?? 0) * 100);
    return {
      kind: "voucher", title: "VOUCHER REVISION", subtitle: before.voucher_no ? `Revision of ${before.voucher_no}` : "Voucher revision", number: no ?? `${before.voucher_no ?? ""} (revision)`, date: args.date ?? before.date,
      meta: [["Original voucher", before.voucher_no ?? "—"], ["Reason", args.reason || m.reason || "—"]],
      sections: [
        { type: "table", columns: [{ key: "entry", label: "Entry", type: "text" }, { key: "amount", label: "Amount", type: "money" }], rows: [{ entry: "Reversal of original", amount: -oldPaise }, { entry: "Re-posted at revised amount", amount: newPaise }], totals: { amount: newPaise - oldPaise } },
        { type: "fields", items: [["Previous amount", money(oldPaise)], ["Revised amount", money(newPaise)], ["Difference", money(newPaise - oldPaise)]] },
      ],
      signatures: [{ label: "Prepared by", name: preparer }, { label: "Approved by", name: ctx.approver ?? "" }],
    };
  }
  if (fn === "generate_document" || fn === "draft_announcement") {
    const body = args.body ?? m.body ?? {};
    const langs = Object.keys(body);
    return {
      kind: "letter", title: String(args.title || m.title || "Circular").replace(/^Circular: /, ""), subtitle: `For ${args.audience_ref || m.audience_ref || "all classes"} · ${m.recipients ?? ""} recipients`.replace(/ · $/, ""), number: no ?? m.doc_no ?? null, date: args.event_date ?? m.date,
      sections: langs.length ? [{ type: "columns", items: langs.map((l) => ({ lang: l, paragraphs: [].concat(body[l]) })) }] : [{ type: "text", paragraphs: [String(args.text ?? "")] }],
      signatures: [{ label: "Principal", name: "" }],
    };
  }
  if (fn === "mark_attendance") {
    const absent = m.absentees ?? m.absent ?? [];
    return {
      kind: "list", title: "ATTENDANCE REGISTER", subtitle: `${m.present ?? args.present ?? "—"} of ${m.total ?? args.total ?? "—"} present`, number: no, date: args.date,
      kpis: [{ label: "Present", value: String(m.present ?? "—") }, { label: "Absent", value: String(absent.length) }, { label: "On roll", value: String(m.total ?? "—") }],
      sections: [{ type: "table", title: "Absent", columns: [{ key: "name", label: "Student", type: "text" }, { key: "grade", label: "Class", type: "text" }], rows: absent.map((s) => ({ name: s.name ?? s.student ?? String(s), grade: s.grade ?? s.class ?? "" })), totals: null }],
      signatures: [{ label: "Class teacher", name: preparer }],
    };
  }
  // Edition 11 (§E3): a parent's leave note is a LETTER to the class teacher — the body is the
  // parent's own words, the signatures are the parent and the teacher
  if (fn === "request_child_leave") {
    return {
      kind: "letter", title: "LEAVE NOTE", subtitle: `${m.student_name ?? "Student"} · ${m.class_label ?? ""} · to ${m.teacher_name ?? "the class teacher"}`,
      number: no ?? "Assigned on approval", date: m.from,
      meta: [["Student", m.student_name ?? "—"], ["Class", m.class_label ?? "—"], ["To", m.teacher_name ?? "the class teacher"], ["From", dateText(m.from)], ["Until", dateText(m.to)], ["Days", String(m.days ?? 1)]],
      sections: [...(m.note ? [{ type: "text", paragraphs: String(m.note).split(/\n\n+/).filter(Boolean) }] : [])],
      notes: (p.checks?.warnings ?? []).map((w) => `Please note: ${w}`),
      signatures: [{ label: "Parent / guardian", name: preparer }, { label: "Class teacher", name: m.teacher_name ?? "" }],
    };
  }
  if (fn === "record_fee_payment") {
    const r = m.receipt ?? {};
    return receiptSpec({ ...r, no: no ?? r.no, amount_paise: r.amount_paise ?? Math.round(Number(args.amount ?? 0) * 100), by: preparer }, { school: ctx.school ?? schoolOf(), draft: runRow.status !== "SUCCEEDED" });
  }
  // ops (E9) + report cards + everything else: a clean record of the preview
  const fields = (m.fields ?? p.fields?.map((f) => f.name) ?? []).filter((k) => m[k] !== undefined);
  const items = fields.map((k) => [m.labels?.[k] ?? label(k), fmtAny(k, m[k])]);
  const tRows = m.table?.rows ?? m.rows ?? null;
  return {
    kind: /certificate/.test(fn) ? "certificate" : "record", title: m.title ?? fn.replace(/_/g, " ").toUpperCase(), subtitle: m.sub ?? "", number: no,
    sections: [...(items.length ? [{ type: "fields", items }] : []), ...(tRows?.length ? [table(tRows, m.table?.columns ?? null, { title: m.table?.title ?? null })] : []), ...(m.note ? [{ type: "text", paragraphs: [m.note] }] : [])],
    notes: p.checks?.effects ?? [], signatures: [{ label: "Prepared by", name: preparer }, ...(ctx.approver ? [{ label: "Approved by", name: ctx.approver }] : [])],
  };
}

/** Fee receipt: the layout a school office actually hands to a parent. */
export function receiptSpec(r, { school, draft = false } = {}) {
  const lines = r.lines?.length ? r.lines : [{ head: r.head ?? "Tuition fee", period: r.period ?? "", amount: r.amount_paise }];
  const meta = [["Student", r.student_name ?? r.student ?? "—"], ["Admission no.", r.adm_no ?? "—"], ["Class", r.class ?? "—"], ["Parent / guardian", r.guardian ?? "—"], ["Payment mode", r.mode ?? "—"], ["Reference / UTR", r.reference ?? "—"], ["Received by", r.by ?? "—"], ["Campus", r.campus_name ?? r.campus ?? "—"]];
  return {
    kind: "receipt", title: "FEE RECEIPT", subtitle: draft ? "Draft · receipt number is assigned when the payment is recorded" : "Original · computer-generated receipt", number: r.no, date: r.date,
    meta, sections: [
      { type: "table", columns: [{ key: "head", label: "Fee head", type: "text" }, { key: "period", label: "Period", type: "text" }, { key: "amount", label: "Amount", type: "money" }], rows: lines.map((l) => ({ head: l.head, period: l.period ?? "", amount: l.amount })), totals: { amount: r.amount_paise } },
      { type: "amount", paise: r.amount_paise, words: amountWords(r.amount_paise) },
      ...(r.balance_after_paise != null ? [{ type: "fields", items: [["Balance due after this payment", money(r.balance_after_paise)], ...(r.due_before_paise != null ? [["Due before payment", money(r.due_before_paise)]] : [])] }] : []),
    ],
    notes: ["Please keep this receipt for your records. Fees once paid are adjusted as per the school fee policy."],
    signatures: [{ label: "Cashier", name: r.by ?? "" }, { label: "Authorised signatory", name: "" }], ...(school ? { school } : {}),
  };
}

export { pdfBytes as specToPdf } from "./cc-docs-pdf.js";
export { specToXlsx } from "./cc-docs-xlsx.js";
export { specToCsv, docBody, docHtml, DOC_CSS, renderSpec, FORMATS, FORMAT_ALIASES, verifyCode } from "./cc-docs-view.js";

/* ── signed links: HMAC-SHA256 over "id.format.exp", 24 h, constant-time compare ── */
function linkSecret() {
  const env = process.env.LEARNX_SECRET_KEY;
  const material = env && env.length >= 32 ? env : get("SELECT value v FROM settings WHERE key='cc.secret_key'")?.v;
  if (material && material.length >= 32) return material;
  const fresh = __lxCrypto.randomBytes(32).toString("hex");
  run("INSERT OR REPLACE INTO settings (key, value) VALUES ('cc.secret_key', ?)", [fresh]);
  return fresh;
}
export function hmacHex(msg) { return createHmac("sha256", linkSecret()).update(String(msg)).digest("hex"); }
const safeEq = (a, b) => { if (a.length !== b.length) return false; try { return timingSafeEqual(Buffer.from(a), Buffer.from(b)); } catch { return false; } };
export const LINK_TTL_MS = 24 * 3600 * 1000;
/** Signed URL that opens anywhere without a session: /api/v1/cc/files/{id}/download/{format}?exp&t */
export function signedLink(id, format, { ttlMs = LINK_TTL_MS, basePath = "/api/v1/cc" } = {}) {
  const exp = Date.now() + ttlMs;
  const t = hmacHex(`${id}.${format}.${exp}`);
  return `${basePath}/files/${encodeURIComponent(id)}/download/${format}?exp=${exp}&t=${t}`;
}
/** Verify a signed link: altered → 403, expired → 410. Returns true or throws {status, code}. */
export function verifySigned(id, format, { t, exp }) {
  const msg = `${id}.${format}.${exp}`;
  if (!t || !exp || !safeEq(hmacHex(msg), String(t))) { const e = new Error("This download link is not valid. Ask the Command Centre for a fresh one."); e.status = 403; e.code = "CC-PERMISSION"; throw e; }
  if (Date.now() > Number(exp)) { const e = new Error("This download link has expired. Ask the Command Centre for a fresh one."); e.status = 410; e.code = "CC-EXPIRED"; throw e; }
  return true;
}
