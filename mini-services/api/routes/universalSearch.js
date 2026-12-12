// B02 / M11 (BNR v3 §12) — Universal Semantic Search v1: identifiers, keyword,
// pages and actions in ONE permission-trimmed query. Finds any record, page or
// action and deep-links to it. v1 scope per the phased plan (P2): exact-ID
// lookup, keyword + fuzzy, pages/actions registry with synonyms; the semantic
// vector layer is the P3 "semantic search layer". Adapted to the existing stack
// (SQLite + LIKE scoring; the spec's PostgreSQL/pgvector text maps 1:1 when the
// DB moves). Security: Aadhaar is never indexed or returned (a 12-digit
// Aadhaar-like query returns no person), amounts/UTRs only for finance roles,
// cashier sees own receipts only, visitors get public pages only.
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, getSetting } from "../lib/db.js";

const r = Router();
const clean = (v) => String(v ?? "").trim();
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);

const FINANCE_ROLES = ["School Admin", "Principal", "Accounts", "Accountant", "Auditor"];
const CASHIER_LIKE = ["Cashier"];
const isFinance = (role) => FINANCE_ROLES.includes(role);
const inr = (n) => `₹${(Math.round(Number(n) * 100) / 100).toLocaleString("en-IN")}`;

/* ---------- query understanding (v1: detectors + intent) ---------- */
function understand(qRaw) {
  const q = clean(qRaw);
  const lower = q.toLowerCase();
  const digits = q.replace(/\D/g, "");
  const u = {
    q, lower, intent: "find",
    isReceipt: /BNR\/[\d-]+\/\d+/i.test(q),
    isInvoice: /^INV\//i.test(q) || /INV\/[\d-]+\/\d+/i.test(q),
    isVoucher: /^VCH-/i.test(q),
    isApplication: /^APP\//i.test(q),
    isEnquiry: /^ENQ-\d+/i.test(q),
    isUtr: /^\d{12}$/.test(digits) && digits.length === 12 && !/[^\d\s]/.test(q),
    isPhone: /^[6-9]\d{9}$/.test(digits) && digits.length === 10,
    isPhoneSuffix: digits.length >= 4 && digits.length <= 10 && /^\d+$/.test(q),
    amount: null,
    admNo: null,
  };
  const amtMatch = lower.replace(/,/g, "").match(/^(?:₹|rs\.?\s*)?(\d+(?:\.\d+)?)(k)?$/i);
  if (amtMatch && (digits.length >= 3 || q.includes("₹"))) u.amount = Math.round(parseFloat(amtMatch[1]) * (amtMatch[2] ? 1000 : 1) * 100) / 100;
  if (/^sohs/i.test(q) || /^bnr\/adm/i.test(q)) u.admNo = q;
  else if (/^\d{3,6}$/.test(q)) u.admNo = q; // short admission no like 2345
  if (/^(collect|print|new|send|issue|admit)\b/.test(lower)) u.intent = "action";
  else if (q.startsWith("?") || /^how\b|^what\b|^why\b/.test(lower)) u.intent = "question";
  return u;
}

/* ---------- fuzzy name scoring (case/space/phonetic-lite, shared idea with the Duplicate Guard) ---------- */
function nameScore(name, q) {
  const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9\u0900-\u097F\u0600-\u06FF]/g, "");
  const n = norm(name), t = norm(q);
  if (!t) return 0;
  if (n === t) return 1;
  if (n.startsWith(t)) return 0.92;
  if (n.includes(t)) return 0.85;
  // every word of the query appears somewhere in the name
  const words = q.toLowerCase().split(/\s+/).filter(w => w.length > 1);
  if (words.length && words.every(w => n.includes(norm(w)))) return 0.8;
  // vowel-insensitive match (Arav ~ Aarav)
  const strip = (s) => s.replace(/[aeiou]/g, "");
  if (strip(n).includes(strip(t))) return 0.7;
  return 0;
}

/* ---------- pages & actions registry (with ERP synonyms) ---------- */
const PAGES = [
  { title: "Dashboard", module: "dashboard", synonyms: ["home", "start"] },
  { title: "Admission Pipeline", module: "admissions", view: "pipeline", synonyms: ["applications", "admissions desk", "pipeline"] },
  { title: "Enquiries", module: "admissions", view: "pipeline", params: { enquiries_grade: "kg" }, synonyms: ["campus visits", "kg visits", "leads"] },
  { title: "KG Admission", module: "admissions", view: "kg", synonyms: ["kg"] },
  { title: "Students", module: "students", synonyms: ["student directory", "all students", "student list"] },
  { title: "Student Dashboard", module: "students", view: "dashboard", synonyms: ["student kpis", "enrollment counts", "admission growth"] },
  { title: "Staff", module: "staff", synonyms: ["teachers", "employees", "hr"] },
  { title: "Fee Management", module: "finance", view: "fee", synonyms: ["fees", "fee desk", "collect fee", "student ledger", "fee position"] },
  { title: "Receipts", module: "finance", view: "fee", params: { tab: "receipts" }, synonyms: ["receipt register", "receipts tab"] },
  { title: "Bank & Cash", module: "finance", view: "bnr-bank", synonyms: ["funds transfer", "contra", "day sheet", "day book", "day close", "cash tally"] },
  { title: "Expenses & Payments", module: "finance", view: "bnr-expenses", synonyms: ["vouchers", "vendor payments", "payment voucher"] },
  { title: "Accounting Management", module: "finance", view: "accounting", synonyms: ["ledger", "chart of accounts", "journal"] },
  { title: "Financial Planning", module: "finance", view: "planning", synonyms: ["budgets", "expense approvals", "p&l", "cash flow"] },
  { title: "Payroll & Payslips", module: "finance", view: "payroll", synonyms: ["salary", "payslip"] },
  { title: "Online Payments", module: "finance", view: "gateway", synonyms: ["gateway", "payment links", "reconciliation", "utr match"] },
  { title: "Report Centre", module: "finance", view: "reports", synonyms: ["reports", "fee collection report", "expense report", "user collection", "fee balance", "day sheet report"] },
  { title: "Setup Health", module: "finance", view: "setup-health", synonyms: ["finance setup", "configuration audit", "system health"] },
  { title: "Operations", module: "operations", synonyms: ["transport", "store", "routes"] },
  { title: "Transport", module: "operations", synonyms: ["routes", "buses", "stops"] },
  { title: "Store", module: "operations", synonyms: ["uniform", "books", "items"] },
  { title: "Communication", module: "communication", synonyms: ["sms", "whatsapp", "templates", "send message"] },
  { title: "PTM Management", module: "communication", view: "ptm", synonyms: ["parent teacher meeting"] },
  { title: "AI Center", module: "ai", synonyms: ["ai studio", "ask the ledger"] },
  { title: "Lesson Plan Studio", module: "academics", view: "lesson-plan", synonyms: ["lesson plans", "5e"] },
  { title: "Exams & Mark Entry", module: "academics", view: "exams", synonyms: ["exams", "marks"] },
  { title: "Report Card Vault", module: "reports", view: "vault", synonyms: ["report cards"] },
  { title: "Executive Board Pack", module: "reports", view: "board-pack", synonyms: ["board pack"] },
  { title: "Attendance Report Studio", module: "reports", view: "attendance", synonyms: ["attendance"] },
  { title: "Roles & Permissions", module: "administration", synonyms: ["roles", "permissions", "rbac"] },
  { title: "Audit Log", module: "administration", view: "audit", synonyms: ["audit trail", "compliance"] },
  { title: "Settings", module: "settings", synonyms: ["school settings", "configuration"] },
];

const ACTIONS = [
  { match: /^collect\s+(?:fee\s+)?(.+)$/i, label: (m) => `Collect fee — ${m[1]}`, module: "finance", view: "fee", kind: "action",
    resolve: async (m, user) => {
      const s = await findStudent(m[1]);
      return s ? { params: { tab: "collect", holder_type: "student", holder_id: s.id }, subtitle: `${s.name} · ${s.admission_no}` } : { subtitle: `No student matches “${m[1]}”` };
    } },
  { match: /^print receipt\s+(.+)$/i, label: (m) => `Print receipt ${m[1]}`, module: "finance", view: "fee", kind: "action",
    resolve: async (m) => {
      const rc = get("SELECT id, receipt_no FROM bnr_receipts WHERE receipt_no LIKE ?", [`%${m[1]}%`]);
      return rc ? { params: { tab: "receipts", receipt_id: rc.id }, subtitle: rc.receipt_no } : { subtitle: `No receipt matches “${m[1]}”` };
    } },
  { match: /^(new|create) enquir/i, label: () => "New enquiry", module: "admissions", view: "pipeline", kind: "action", params: { enq_open: 1 }, subtitle: "Admission Pipeline › Enquiries" },
  { match: /^(new|create) (expense|payment)/i, label: () => "New expense / payment", module: "finance", view: "bnr-expenses", kind: "action", subtitle: "Expenses & Payments" },
  { match: /^quick admit\b/i, label: () => "Quick Admit (walk-in)", module: "students", kind: "action", params: { quick_admit: 1 }, subtitle: "Students › Quick Admit" },
  { match: /^(new|create) (student|admission)/i, label: () => "Quick Admit (walk-in)", module: "students", kind: "action", params: { quick_admit: 1 }, subtitle: "Students › Quick Admit" },
  { match: /^(send|new) (sms|message|announcement)/i, label: () => "Send message", module: "communication", kind: "action", subtitle: "Communication Center" },
];

async function findStudent(q) {
  const like = `%${q}%`;
  return get(`SELECT s.id, s.first_name||' '||COALESCE(s.last_name,'') name, s.admission_no
    FROM students s WHERE s.admission_no LIKE ? OR (s.first_name||' '||COALESCE(s.last_name,'')) LIKE ?
    ORDER BY CASE WHEN s.admission_no LIKE ? THEN 0 ELSE 1 END LIMIT 1`, [like, like, like]);
}

/* ---------- retrievers ---------- */
function searchPeople(u, user, limit) {
  const like = `%${u.q}%`;
  const out = [];
  const students = all(`SELECT s.id, s.first_name||' '||COALESCE(s.last_name,'') name, s.admission_no, s.status,
      g.name grade, sec.name section, gu.full_name guardian, gu.phone
    FROM students s LEFT JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id
    LEFT JOIN guardians gu ON gu.id=s.guardian_id
    WHERE s.first_name LIKE ? OR s.last_name LIKE ? OR (s.first_name||' '||COALESCE(s.last_name,'')) LIKE ?
       OR s.admission_no LIKE ? OR gu.phone LIKE ?
    ORDER BY s.status='Active' DESC LIMIT ?`, [like, like, like, like, `%${u.isPhoneSuffix ? u.q.replace(/\D/g, "") : like}%`, limit])
    .map(s => ({ kind: "people", type: "student", id: s.id, title: s.name, score: nameScore(s.name, u.q) || 0.6,
      subtitle: `Adm. ${s.admission_no} · ${s.grade || ""}${s.section ? `-${s.section}` : ""} · ${s.guardian || "—"}${s.status !== "Active" ? ` · ${s.status}` : ""}`,
      status: s.status, nav: { module: "students", view: "profile", params: { id: s.id } } }));
  out.push(...students);
  const applicants = all(`SELECT a.id, a.student_name, a.application_no, a.stage, g.name grade FROM admissions a
    LEFT JOIN grades g ON g.id=a.grade_applied_id
    WHERE a.student_name LIKE ? OR a.application_no LIKE ? OR a.guardian_phone LIKE ? LIMIT ?`, [like, like, `%${u.q.replace(/\D/g, "") || u.q}%`, Math.min(4, limit)])
    .map(a => ({ kind: "people", type: "applicant", id: a.id, title: a.student_name, score: nameScore(a.student_name, u.q) || 0.55,
      subtitle: `${a.application_no} · ${a.grade || "—"} · Applicant ${a.stage}`, nav: { module: "admissions", view: "application", params: { id: a.id } } }));
  out.push(...applicants);
  try {
    const enquiries = all(`SELECT e.id, e.student_name, e.enquiry_no, e.status, e.grade_id FROM bnr_enquiries e
      WHERE e.student_name LIKE ? OR e.family_name LIKE ? OR e.guardian_phone LIKE ? OR e.enquiry_no LIKE ? LIMIT ?`,
      [like, like, `%${u.q.replace(/\D/g, "") || u.q}%`, like, Math.min(4, limit)])
      .map(e => ({ kind: "people", type: "enquiry", id: e.id, title: e.student_name, score: nameScore(e.student_name, u.q) || 0.5,
        subtitle: `${e.enquiry_no} · Enquiry ${e.status}`, status: e.status, nav: { module: "admissions", view: "pipeline", params: { enquiries_grade: "" } } }));
    out.push(...enquiries);
  } catch { }
  const staff = all(`SELECT u.id, u.name, u.role, u.employee_id FROM users u WHERE u.name LIKE ? OR u.email LIKE ? OR u.employee_id LIKE ? LIMIT ?`, [like, like, like, Math.min(4, limit)])
    .map(s => ({ kind: "people", type: "staff", id: s.id, title: s.name, score: nameScore(s.name, u.q) || 0.5,
      subtitle: `${s.role}${s.employee_id ? ` · ${s.employee_id}` : ""}`, nav: { module: "staff", view: "employee", params: { id: s.id } } }));
  out.push(...staff);
  const vendors = all(`SELECT id, name, status FROM vendors WHERE name LIKE ? LIMIT 3`, [like])
    .map(v => ({ kind: "people", type: "vendor", id: v.id, title: v.name, score: 0.45, subtitle: `Vendor · ${v.status}`, nav: { module: "finance", view: "planning" } }));
  out.push(...vendors);
  return out.filter(x => x.score > 0.25).sort((a, b) => b.score - a.score).slice(0, limit);
}

function searchFinance(u, user, limit) {
  if (!isFinance(user?.role) && !CASHIER_LIKE.includes(user?.role)) return []; // S3: teacher sees no finance
  const own = CASHIER_LIKE.includes(user?.role) ? "AND rc.collected_by=?" : "";
  const ownParams = CASHIER_LIKE.includes(user?.role) ? [user.id] : [];
  const out = [];
  // receipts by number / UTR / amount / holder
  const like = `%${u.q}%`;
  let receiptWhere = `(rc.receipt_no LIKE ?`;
  const params = [like, ...ownParams];
  if (u.isUtr && isFinance(user?.role)) { receiptWhere += ` OR EXISTS (SELECT 1 FROM bnr_receipt_payments p WHERE p.receipt_id=rc.id AND p.revision=rc.revision AND p.utr=?)`; params.push(u.q.replace(/\s/g, "")); }
  if (u.amount != null && isFinance(user?.role)) { receiptWhere += ` OR ABS(rc.total-?)<0.01`; params.push(u.amount); }
  receiptWhere += `)`;
  const holders = all(`SELECT rc.id, rc.receipt_no, rc.revision, rc.receipt_date, rc.total, rc.status, rc.holder_type, rc.holder_id FROM bnr_receipts rc WHERE ${receiptWhere} ${own} ORDER BY rc.id DESC LIMIT ?`, [...params, limit]);
  for (const rc of holders) {
    const h = rc.holder_type === "student"
      ? get("SELECT first_name||' '||COALESCE(last_name,'') n, admission_no FROM students WHERE id=?", [rc.holder_id])
      : get("SELECT student_name n, application_no admission_no FROM admissions WHERE id=?", [rc.holder_id]);
    out.push({ kind: "finance", type: "receipt", id: rc.id, title: `Receipt ${rc.receipt_no}${rc.revision > 1 ? ` R${rc.revision}` : ""}`,
      score: u.isReceipt || u.isUtr ? 1 : 0.7, subtitle: `${h?.n || ""} · ${inr(rc.total)} · ${rc.receipt_date}`,
      status: rc.status === "cancelled" ? "Cancelled" : rc.revision > 1 ? `Revised R${rc.revision}` : "Issued",
      nav: { module: "finance", view: "fee", params: { tab: "receipts", receipt_id: rc.id } } });
  }
  // vouchers
  const vouchers = all(`SELECT v.id, v.voucher_no, v.kind, v.date, v.amount, v.status FROM vouchers v
    WHERE (v.voucher_no LIKE ? ${u.amount != null && isFinance(user?.role) ? "OR ABS(v.amount-?)<0.01" : ""}) LIMIT ?`,
    u.amount != null && isFinance(user?.role) ? [like, u.amount, Math.min(5, limit)] : [like, Math.min(5, limit)]);
  for (const v of vouchers) out.push({ kind: "finance", type: "voucher", id: v.id, title: `Voucher ${v.voucher_no}`, score: u.isVoucher ? 1 : 0.65,
    subtitle: `${v.kind} · ${inr(v.amount)} · ${v.date}`, status: v.status, nav: { module: "finance", view: "accounting" } });
  // legacy invoices
  try {
    const invoices = all(`SELECT id, invoice_no, status, balance, net_amount FROM invoices WHERE invoice_no LIKE ? LIMIT 4`, [like]);
    for (const i of invoices) out.push({ kind: "finance", type: "invoice", id: i.id, title: `Invoice ${i.invoice_no}`, score: u.isInvoice ? 1 : 0.65,
      subtitle: `${i.status} · balance ${inr(i.balance)}`, nav: { module: "finance", view: "fee" } });
  } catch { }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

function searchAcademics(u, limit) {
  const like = `%${u.q}%`;
  const out = [];
  try {
    for (const lp of all(`SELECT lp.id, lp.title, g.name grade FROM lp_plans lp LEFT JOIN grades g ON g.id=lp.grade_id WHERE lp.title LIKE ? OR lp.subject LIKE ? LIMIT ?`, [like, like, Math.min(5, limit)]))
      out.push({ kind: "academics", type: "lesson_plan", id: lp.id, title: lp.title, score: 0.6, subtitle: `Lesson plan · ${lp.grade || "—"}`, nav: { module: "academics", view: "lesson-plan", params: { id: lp.id, open: String(lp.id) } } });
    for (const a of all(`SELECT sa.id, sa.title, sub.name subj FROM studio_assessments sa LEFT JOIN subjects sub ON sub.id=sa.subject_id WHERE sa.title LIKE ? AND sa.artifact_type='QUESTION_PAPER' LIMIT 4`, [like]))
      out.push({ kind: "academics", type: "question_paper", id: a.id, title: a.title, score: 0.6, subtitle: `Question paper · ${a.subj || "—"}`, nav: { module: "ai", view: "studio", params: { paper: String(a.id) } } });
  } catch { }
  try {
    for (const rt of all(`SELECT id, name FROM bnr_transport_routes WHERE name LIKE ? LIMIT 3`, [like]))
      out.push({ kind: "operations", type: "route", id: rt.id, title: rt.name, score: 0.55, subtitle: "Transport route", nav: { module: "operations" } });
  } catch { }
  return out.slice(0, limit);
}

function searchPages(u) {
  const t = u.lower;
  if (!t) return [];
  return PAGES.filter(p => p.title.toLowerCase().includes(t) || p.synonyms.some(s => s.includes(t) || t.includes(s)))
    .map(p => ({ kind: "pages", type: "page", id: p.title, title: p.title, score: 0.75, subtitle: "Page", nav: { module: p.module, view: p.view, params: p.params } }));
}

async function searchActions(u, user) {
  const out = [];
  for (const a of ACTIONS) {
    const m = u.q.match(a.match);
    if (m) {
      const extra = a.resolve ? await a.resolve(m, user) : { params: a.params, subtitle: a.subtitle };
      out.push({ kind: "actions", type: "action", id: a.label(m), title: a.label(m), score: 0.95,
        subtitle: extra?.subtitle || a.subtitle || "", nav: { module: a.module, view: a.view, params: extra?.params || a.params } });
    }
  }
  return out;
}

/* ---------- the unified query ---------- */
async function universalSearch(q, user, { types, limit = 8 } = {}) {
  const u = understand(q);
  const wants = (t) => !types || !types.length || types.includes(t);
  // S8: Aadhaar-like input (12 digits) NEVER returns people; only finance UTR matches.
  const groups = {};
  let any = 0;
  if (wants("people") && !u.isUtr) groups.people = searchPeople(u, user, limit);
  if (wants("finance")) groups.finance = searchFinance(u, user, limit);
  if (wants("academics")) groups.academics = searchAcademics(u, limit);
  if (wants("pages")) groups.pages = searchPages(u);
  if (wants("actions")) groups.actions = await searchActions(u, user);
  for (const g of Object.values(groups)) any += g.length;
  // zero-result logging + suggestions (S9 quality loop)
  let suggestions = [];
  if (any === 0 && u.q) {
    try { run("INSERT INTO search_query_log (query, user_id, user_name, zero_results, result_count, at) VALUES (?,?,?,1,0,?)", [u.q, user?.id ?? 0, user?.name || "", nowLocal()]); } catch { }
    suggestions = PAGES.slice(0, 5).map(p => p.title);
  } else if (u.q) {
    try { run("INSERT INTO search_query_log (query, user_id, user_name, zero_results, result_count, at) VALUES (?,?,?,0,?,?)", [u.q, user?.id ?? 0, user?.name || "", any, nowLocal()]); } catch { }
  }
  return {
    query: u.q, intent: u.intent, detected: { receipt: u.isReceipt, utr: u.isUtr, amount: u.amount, phone: u.isPhone || u.isPhoneSuffix, admission_no: u.admNo },
    groups, total: any,
    suggestions,
    note: "Permission-trimmed inside the query — amounts and UTRs only for finance roles; cashier sees own receipts; Aadhaar is never searched.",
  };
}

/* ---------- API (spec §12.7 paths, adapted aliases) ---------- */
async function handleSearch(req, res) {
  const q = clean(req.query.q);
  if (!q || q.length < 2) return res.json(ok({ query: q, intent: "find", detected: {}, groups: {}, total: 0, suggestions: [] }));
  const types = req.query.types ? String(req.query.types).split(",") : null;
  const started = Date.now();
  const payload = await universalSearch(q, req.user, { types, limit: Math.min(20, Number(req.query.limit) || 8) });
  // S-audit: sensitive searches (identifiers / amounts) are audited
  if (payload.detected.utr || payload.detected.amount || payload.detected.receipt) {
    try { audit(req.user, "SEARCH_SENSITIVE", "search", 0, { q, ms: Date.now() - started }); } catch { }
  }
  res.json(ok({ ...payload, ms: Date.now() - started }));
}
r.get("/api/v1/search", requireAuth(), handleSearch);
r.get("/api/search/universal", requireAuth(), handleSearch);

/* typeahead (< 120 ms budget): one cheap pass over people + pages */
r.get("/api/v1/search/suggest", requireAuth(), (req, res) => {
  const q = clean(req.query.q);
  if (q.length < 2) return res.json(ok({ suggestions: [] }));
  const like = `%${q}%`;
  const people = all(`SELECT s.id, s.first_name||' '||COALESCE(s.last_name,'') name, s.admission_no FROM students s
    WHERE (s.first_name||' '||COALESCE(s.last_name,'')) LIKE ? OR s.admission_no LIKE ? LIMIT 5`, [like, like])
    .map(s => ({ label: s.name, sub: s.admission_no, kind: "student" }));
  const pages = searchPages(understand(q)).slice(0, 3).map(p => ({ label: p.title, sub: "Page", kind: "page" }));
  res.json(ok({ suggestions: [...people, ...pages] }));
});
r.get("/api/search/suggest", requireAuth(), (req, res) => {
  const q = clean(req.query.q);
  if (q.length < 2) return res.json(ok({ suggestions: [] }));
  const like = `%${q}%`;
  const people = all(`SELECT s.id, s.first_name||' '||COALESCE(s.last_name,'') name, s.admission_no FROM students s
    WHERE (s.first_name||' '||COALESCE(s.last_name,'')) LIKE ? OR s.admission_no LIKE ? LIMIT 5`, [like, like])
    .map(s => ({ label: s.name, sub: s.admission_no, kind: "student" }));
  const pages = searchPages(understand(q)).slice(0, 3).map(p => ({ label: p.title, sub: "Page", kind: "page" }));
  res.json(ok({ suggestions: [...people, ...pages] }));
});

/* feedback (quality loop) */
function logFeedback(req, res) {
  const b = req.body || {};
  const line = `${b.query || ""} | feedback: ${b.useful ? "useful" : "not useful"} | ${b.result_ref || ""}`;
  try { run("INSERT INTO search_query_log (query, user_id, user_name, zero_results, result_count, at) VALUES (?,?,?,0,-1,?)", [line, req.user?.id ?? 0, req.user?.name || "", nowLocal()]); } catch { }
  res.json(ok({ logged: true }));
}
r.post("/api/v1/search/feedback", requireAuth(), logFeedback);
r.post("/api/search/feedback", requireAuth(), logFeedback);

/* visitor search: public pages only — never a person, invoice or document (S5) */
const PUBLIC_PAGES = [
  { title: "About the school", url: "/about" },
  { title: "Admissions process", url: "/admissions" },
  { title: "Published fee structure", url: "/fees" },
  { title: "Events", url: "/events" },
  { title: "Notices", url: "/notices" },
  { title: "Contact us", url: "/contact" },
  { title: "Help", url: "/help" },
];
r.get("/api/v1/public/search", (req, res) => {
  const q = clean(req.query.q).toLowerCase();
  const results = q ? PUBLIC_PAGES.filter(p => p.title.toLowerCase().includes(q)) : [];
  res.json(ok({ results, note: "Public pages only — no personal data is ever returned to visitors." }));
});
r.get("/api/public/search", (req, res) => {
  const q = clean(req.query.q).toLowerCase();
  const results = q ? PUBLIC_PAGES.filter(p => p.title.toLowerCase().includes(q)) : [];
  res.json(ok({ results, note: "Public pages only — no personal data is ever returned to visitors." }));
});

export default r;
