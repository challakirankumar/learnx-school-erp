// Student Fee Account — the one place a student's fees live.
//   Every screen that shows or edits a student's fees (Student 360, Parent
//   Accounts, Fee Management, the Collection Desk) reads and writes through
//   this service, so a change made anywhere shows up everywhere and posts to
//   the accounting ledger:
//     · statement of account (invoices, invoice lines, adjustments, payments,
//       running balance) and the family view across siblings
//     · edits: add a charge, discount / waiver, late-fee waiver, change due date,
//       record a payment, cancel a receipt, split into instalments, remind
//     · approval rules: Admin/Principal apply directly; Accounts staff apply
//       up to the auto-approve limit, larger ones become proposals
//   Plus the Fee Management workspace: dashboard (ageing, trend, forecast,
//   grade-wise), explainable defaulter risk, reminder automation rules,
//   invoice generation wizard, late fines, approvals inbox and reports.
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, int, db } from "../lib/db.js";
import { emitPostingEvent } from "./accountingV2.js";

const r = Router();
const FIN = ["School Admin", "Principal", "Accounts", "School Super Admin"];
const APPROVERS = ["School Admin", "Principal", "School Super Admin"];
const VIEW = [...FIN, "Registrar", "Co-ordinator"];
const has = (t) => !!get("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", [t]);
const cols = (t) => new Set(all(`PRAGMA table_info(${t})`).map(c => c.name));
const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const m2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);

/* ---------------- schema (idempotent) ---------------- */
run(`CREATE TABLE IF NOT EXISTS invoice_lines (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_id INTEGER NOT NULL,
  head_id INTEGER, label TEXT NOT NULL, kind TEXT NOT NULL, amount REAL NOT NULL, reason TEXT,
  proposal_id INTEGER, created_by TEXT, created_at TEXT DEFAULT (datetime('now')))`);
run(`CREATE TABLE IF NOT EXISTS fee_reminder_rules (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
  offset_days INTEGER NOT NULL, channel TEXT NOT NULL, template TEXT, min_balance REAL DEFAULT 0,
  cooldown_days INTEGER DEFAULT 3, active INTEGER DEFAULT 1, last_run_at TEXT, last_run_count INTEGER)`);
run(`CREATE TABLE IF NOT EXISTS fee_account_settings (key TEXT PRIMARY KEY, value TEXT)`);
for (const [c, t] of [["invoice_id", "INTEGER"], ["payload_json", "TEXT"]]) if (!cols("fee_proposals").has(c)) run(`ALTER TABLE fee_proposals ADD COLUMN ${c} ${t}`);
for (const [c, t] of [["reference", "TEXT"], ["cancelled_reason", "TEXT"], ["cancelled_by", "TEXT"], ["cancelled_at", "TEXT"], ["remarks", "TEXT"]]) if (!cols("payments").has(c)) run(`ALTER TABLE payments ADD COLUMN ${c} ${t}`);
for (const [c, t] of [["message", "TEXT"], ["rule_id", "INTEGER"], ["sent_by", "TEXT"]]) if (!cols("fee_reminders").has(c)) run(`ALTER TABLE fee_reminders ADD COLUMN ${c} ${t}`);
for (const [c, t] of [["notes", "TEXT"], ["updated_at", "TEXT"]]) if (!cols("invoices").has(c)) run(`ALTER TABLE invoices ADD COLUMN ${c} ${t}`);
run("CREATE INDEX IF NOT EXISTS ix_invoice_lines_inv ON invoice_lines(invoice_id)");
run("CREATE INDEX IF NOT EXISTS ix_payments_inv ON payments(invoice_id)");
run("CREATE INDEX IF NOT EXISTS ix_invoices_student ON invoices(student_id)");

/* posting rules this service needs (versioned data, added once) */
const RULES = [
  ["fee.charge_raised", "Fee charge raised: Dr Fee Receivable, Cr fee income", [
    { account: "1300", side: "debit", expr: "amount", party: "student" },
    { account: "payload.income_account_id", side: "credit", expr: "amount", fallback: "4100" }]],
  ["fee.waiver_granted", "Fee waiver / discount: Dr Discount Allowed, Cr Fee Receivable", [
    { account: "5950", side: "debit", expr: "amount" },
    { account: "1300", side: "credit", expr: "amount", party: "student" }]],
  ["fee.receipt_cancelled", "Receipt cancelled: Dr Fee Receivable, Cr Cash/Bank", [
    { account: "1300", side: "debit", expr: "amount", party: "student" },
    { account: "mode_account", side: "credit", expr: "amount" }]],
];
try {
  if (has("posting_rules")) for (const [ev, desc, lines] of RULES)
    if (!get("SELECT 1 FROM posting_rules WHERE event_type=?", [ev]))
      run("INSERT INTO posting_rules (event_type, description, lines_json, version, effective_from, active) VALUES (?,?,?,1,?,1)", [ev, desc, JSON.stringify(lines), "2026-04-01"]);
} catch (e) { console.warn("[feeAccount] posting rules:", e.message); }

const SETTINGS_DEFAULT = { auto_approve_limit: 2000, late_fee_cap: 2500, grace_days: 5 };
function settings() {
  const s = { ...SETTINGS_DEFAULT };
  for (const row of all("SELECT key, value FROM fee_account_settings")) s[row.key] = isNaN(Number(row.value)) ? row.value : Number(row.value);
  return s;
}

function seedRules() {
  if (get("SELECT COUNT(*) c FROM fee_reminder_rules").c) return;
  const rows = [
    ["Gentle heads-up", -7, "WhatsApp", "Dear {guardian}, {student}'s {term} fee of {balance} is due on {due_date}. Pay online: {link}"],
    ["Due today", 0, "SMS+WhatsApp", "Reminder: {student}'s fee of {balance} is due today. Ignore if already paid."],
    ["First overdue notice", 7, "SMS+WhatsApp+Email", "{student}'s fee of {balance} is {days} days overdue. A late fee applies from day {grace}. Pay: {link}"],
    ["Second overdue notice", 21, "Email+WhatsApp", "Second reminder — {balance} outstanding for {student} ({days} days). Please contact the accounts office if you need an instalment plan."],
    ["Escalate to principal", 45, "Call list", "Accounts to call the family; principal letter if no response in 7 days."],
  ];
  for (const [n, o, c, t] of rows) run("INSERT INTO fee_reminder_rules (name, offset_days, channel, template, min_balance, cooldown_days, active) VALUES (?,?,?,?,500,3,1)", [n, o, c, t]);
}

/* keep invoice status honest: Overdue is computed from due date + balance */
let lastSync = 0;
function syncStatuses(force) {
  if (!force && Date.now() - lastSync < 60e3) return;
  lastSync = Date.now();
  const t = today();
  run("UPDATE invoices SET status='Overdue' WHERE balance > 0.009 AND due_date < ? AND status IN ('Issued','Partial')", [t]);
  run("UPDATE invoices SET status=CASE WHEN paid_amount > 0.009 THEN 'Partial' ELSE 'Issued' END WHERE status='Overdue' AND (due_date >= ? OR due_date IS NULL) AND balance > 0.009", [t]);
  run("UPDATE invoices SET status='Paid' WHERE balance <= 0.009 AND status NOT IN ('Paid','Cancelled','Waived')");
}

/* recompute an invoice from its base (structure amount, frozen the first time it
   is touched) + adjustment lines − successful payments */
for (const [c, t] of [["base_amount", "REAL"]]) if (!cols("invoices").has(c)) run(`ALTER TABLE invoices ADD COLUMN ${c} ${t}`);
function ensureBase(inv) {
  if (inv.base_amount != null) return inv.base_amount;
  const lines = get("SELECT COALESCE(SUM(amount),0) v FROM invoice_lines WHERE invoice_id=?", [inv.id]).v;
  const base = m2(inv.net_amount - lines);
  run("UPDATE invoices SET base_amount=? WHERE id=?", [base, inv.id]);
  inv.base_amount = base;
  return base;
}
function recompute(invId) {
  const inv = get("SELECT * FROM invoices WHERE id=?", [invId]);
  if (!inv) return null;
  const base = ensureBase(inv);
  const lines = get("SELECT COALESCE(SUM(amount),0) v FROM invoice_lines WHERE invoice_id=?", [inv.id]).v;
  const pr = get("SELECT COUNT(*) n, COALESCE(SUM(CASE WHEN status='Success' THEN amount END),0) v FROM payments WHERE invoice_id=?", [inv.id]);
  const paid = pr.n ? pr.v : inv.paid_amount; // legacy rows with no receipt keep their paid figure
  const net = m2(Math.max(0, base + lines));
  const bal = m2(Math.max(0, net - paid));
  let status = bal <= 0.009 ? (paid > 0 ? "Paid" : "Waived") : paid > 0.009 ? "Partial" : "Issued";
  if (bal > 0.009 && inv.due_date && inv.due_date < today()) status = "Overdue";
  if (inv.status === "Cancelled") status = "Cancelled";
  run("UPDATE invoices SET net_amount=?, paid_amount=?, balance=?, status=?, updated_at=datetime('now') WHERE id=?", [net, m2(paid), bal, status, inv.id]);
  return get("SELECT * FROM invoices WHERE id=?", [inv.id]);
}
function applyLine(inv, { kind, head_id, label, amount, reason }, user, proposalId) {
  // amount is signed: charges +, discounts/waivers −
  const signed = ["charge", "late_fee"].includes(kind) ? Math.abs(amount) : -Math.abs(amount);
  if (signed < 0) {
    const cur = get("SELECT balance FROM invoices WHERE id=?", [inv.id]).balance;
    if (Math.abs(signed) > cur + 0.009) throw Object.assign(new Error(`Reduction ₹${Math.abs(signed)} is more than the open balance ₹${cur}`), { status: 400 });
  }
  ensureBase(inv);
  const id = run("INSERT INTO invoice_lines (invoice_id, head_id, label, kind, amount, reason, proposal_id, created_by) VALUES (?,?,?,?,?,?,?,?)",
    [inv.id, head_id || null, label, kind, signed, reason || null, proposalId || null, user?.name || "system"]).lastInsertRowid;
  const after = recompute(inv.id);
  run("INSERT INTO fee_ledger_entries (student_id, ref_no, ref_type, debit, credit, memo, posted_at) VALUES (?,?,?,?,?,?,datetime('now'))",
    [inv.student_id, inv.invoice_no, `invoice_${kind}`, signed > 0 ? signed : 0, signed < 0 ? -signed : 0, `${label}${reason ? " — " + reason : ""}`]);
  try {
    if (signed > 0) {
      const head = head_id ? get("SELECT income_account_id FROM fee_heads WHERE id=?", [head_id]) : null;
      emitPostingEvent({ source_module: "Fee Management", source_id: `invline:${id}`, event_type: "fee.charge_raised",
        payload: { amount: signed, income_account_id: head?.income_account_id || null, narration: `${label} — ${inv.invoice_no}`, date: today() }, actor: user?.name });
    } else {
      emitPostingEvent({ source_module: "Fee Management", source_id: `invline:${id}`, event_type: "fee.waiver_granted",
        payload: { amount: -signed, narration: `${label} — ${inv.invoice_no}${reason ? " (" + reason + ")" : ""}`, date: today() }, actor: user?.name });
    }
  } catch (e) { console.warn("[fee-account→ledger]", e.message); }
  return { line_id: id, invoice: after };
}
function nextNo(prefix, table, col) {
  let n = get(`SELECT COUNT(*) c FROM ${table}`).c, no;
  do { n += 1; no = `${prefix}${String(n).padStart(5, "0")}`; } while (get(`SELECT 1 FROM ${table} WHERE ${col}=?`, [no]));
  return no;
}
function recordPayment(inv, { amount, mode, reference, remarks, paid_at }, user) {
  amount = m2(amount);
  if (!(amount > 0)) throw Object.assign(new Error("Amount must be more than zero"), { status: 400 });
  if (amount > inv.balance + 0.009) throw Object.assign(new Error(`Amount is more than the open balance of ₹${inv.balance}`), { status: 400 });
  if (["Cheque", "Bank Transfer", "NEFT", "UPI", "Card", "Online"].includes(mode) && !String(reference || "").trim() && mode !== "Online")
    throw Object.assign(new Error(`Enter the ${mode} reference number`), { status: 400 });
  const rc = `RCPT-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 10)}`;
  const pid = run(`INSERT INTO payments (receipt_no, invoice_id, student_id, amount, mode, paid_at, collected_by, status, reference, remarks)
    VALUES (?,?,?,?,?,?,?, 'Success', ?, ?)`, [rc, inv.id, inv.student_id, amount, mode || "Cash", paid_at || new Date().toISOString().replace("T", " ").slice(0, 19), user?.id || null, reference || null, remarks || null]).lastInsertRowid;
  const after = recompute(inv.id);
  run("INSERT INTO fee_ledger_entries (student_id, ref_no, ref_type, debit, credit, memo, posted_at) VALUES (?,?,?,0,?,?,datetime('now'))",
    [inv.student_id, rc, "payment", amount, `Payment ${mode} against ${inv.invoice_no}`]);
  try {
    emitPostingEvent({ source_module: "Fee Management", source_id: `receipt:${rc}`, event_type: "fee.payment_received",
      payload: { amount, mode: mode || "Cash", date: today(), narration: `Fee collection ${rc} — invoice ${inv.invoice_no}` }, actor: user?.name });
  } catch (e) { console.warn("[fee-account→ledger]", e.message); }
  return { payment_id: pid, receipt_no: rc, invoice: after };
}

/* ---------- read model ---------- */
function studentRow(id) {
  return get(`SELECT st.id, st.admission_no, st.first_name||' '||COALESCE(st.last_name,'') name, st.grade_id, g.name grade, s.name section, st.roll_no, st.status,
      gu.id guardian_id, gu.full_name guardian, gu.phone, gu.email, gu.relation
    FROM students st LEFT JOIN grades g ON g.id=st.grade_id LEFT JOIN sections s ON s.id=st.section_id LEFT JOIN guardians gu ON gu.id=st.guardian_id WHERE st.id=?`, [id]);
}
export function feeAccount(id) {
  syncStatuses();
  const st = studentRow(id);
  if (!st) return null;
  const invoices = all(`SELECT i.*, fs.name structure FROM invoices i LEFT JOIN fee_structures fs ON fs.id=i.structure_id WHERE i.student_id=? ORDER BY COALESCE(i.issue_date, i.created_at), i.id`, [id]).map(i => {
    const extra = all("SELECT * FROM invoice_lines WHERE invoice_id=? ORDER BY id", [i.id]);
    const base = i.base_amount != null ? i.base_amount : m2(i.net_amount - extra.reduce((t, l) => t + l.amount, 0));
    let lines = i.structure_id ? all(`SELECT fh.id head_id, fh.name head, fsh.amount FROM fee_structure_heads fsh JOIN fee_heads fh ON fh.id=fsh.head_id WHERE fsh.structure_id=?`, [i.structure_id]) : [];
    const sl = lines.reduce((t, l) => t + l.amount, 0);
    // structures carry a billing %; scale the head split so lines add up to the base
    if (sl > 0 && Math.abs(sl - base) > 0.5) lines = lines.map(l => ({ ...l, amount: m2(l.amount * base / sl) }));
    if (!lines.length && base) lines = [{ head_id: null, head: i.term || "Fee", amount: base }];
    const payments = all(`SELECT p.*, u.name collected_by_name FROM payments p LEFT JOIN users u ON u.id=p.collected_by WHERE p.invoice_id=? ORDER BY p.paid_at, p.id`, [i.id]);
    const overdue_days = i.balance > 0.009 && i.due_date && i.due_date < today() ? daysBetween(i.due_date, today()) : 0;
    return { ...i, base, lines, adjustments: extra, payments, overdue_days };
  });
  // statement: chronological, running balance
  const ev = [];
  for (const i of invoices) {
    ev.push({ date: (i.issue_date || i.created_at || "").slice(0, 10), kind: "invoice", ref: i.invoice_no, text: `${i.term || "Invoice"}${i.structure ? " · " + i.structure : ""}`, debit: i.base, credit: 0, invoice_id: i.id });
    for (const a of i.adjustments) ev.push({ date: (a.created_at || "").slice(0, 10), kind: a.kind, ref: i.invoice_no, text: `${a.label}${a.reason ? " — " + a.reason : ""}`, debit: a.amount > 0 ? a.amount : 0, credit: a.amount < 0 ? -a.amount : 0, invoice_id: i.id, by: a.created_by });
    for (const p of i.payments) ev.push({ date: (p.paid_at || "").slice(0, 10), kind: p.status === "Success" ? "payment" : "payment_cancelled", ref: p.receipt_no, text: `${p.mode}${p.reference ? " · " + p.reference : ""}${p.status !== "Success" ? " (cancelled)" : ""}`, debit: 0, credit: p.status === "Success" ? p.amount : 0, invoice_id: i.id, payment_id: p.id, by: p.collected_by_name });
  }
  ev.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  let run_ = 0;
  for (const e of ev) { run_ = m2(run_ + e.debit - e.credit); e.balance = run_; }
  const totals = invoices.filter(i => i.status !== "Cancelled").reduce((t, i) => ({ billed: m2(t.billed + i.net_amount), paid: m2(t.paid + i.paid_amount), due: m2(t.due + i.balance), adjustments: m2(t.adjustments + i.adjustments.reduce((x, a) => x + a.amount, 0)) }), { billed: 0, paid: 0, due: 0, adjustments: 0 });
  const overdue = invoices.filter(i => i.overdue_days > 0);
  totals.overdue = m2(overdue.reduce((t, i) => t + i.balance, 0));
  const nextDue = invoices.filter(i => i.balance > 0.009 && i.due_date >= today()).sort((a, b) => a.due_date.localeCompare(b.due_date))[0] || null;
  const family = st.phone ? all(`SELECT x.id, x.first_name||' '||COALESCE(x.last_name,'') name, g.name grade, s.name section,
      (SELECT COALESCE(SUM(balance),0) FROM invoices i WHERE i.student_id=x.id AND i.status NOT IN ('Cancelled')) due
    FROM students x JOIN guardians gu ON gu.id=x.guardian_id LEFT JOIN grades g ON g.id=x.grade_id LEFT JOIN sections s ON s.id=x.section_id
    WHERE gu.phone=? AND x.status='Active' ORDER BY x.id`, [st.phone]) : [];
  const proposals = all("SELECT * FROM fee_proposals WHERE student_id=? ORDER BY id DESC LIMIT 20", [id]).map(p => ({ ...p, payload: J(p.payload_json, null) }));
  const concessions = has("concessions") ? all("SELECT * FROM concessions WHERE student_id=? ORDER BY id DESC", [id]) : [];
  const plans = has("instalment_plans") ? all("SELECT * FROM instalment_plans WHERE student_id=? ORDER BY id DESC", [id]).map(p => ({ ...p, instalments: J(p.instalments_json, []) })) : [];
  const reminders = all(`SELECT r.*, i.invoice_no FROM fee_reminders r JOIN invoices i ON i.id=r.invoice_id WHERE i.student_id=? ORDER BY r.id DESC LIMIT 20`, [id]);
  const onTime = invoices.filter(i => i.status === "Paid" && i.payments.length).map(i => {
    const last = i.payments.filter(p => p.status === "Success").map(p => p.paid_at).sort().pop();
    return last && i.due_date ? (last.slice(0, 10) <= i.due_date ? 1 : 0) : null;
  }).filter(x => x != null);
  const behaviour = { paid_on_time: onTime.length ? Math.round(onTime.reduce((t, x) => t + x, 0) / onTime.length * 100) : null, invoices_paid: onTime.length };
  const heads = all("SELECT id, code, name, type FROM fee_heads WHERE COALESCE(active,1)=1 ORDER BY id");
  return { student: st, invoices: invoices.reverse(), statement: ev.reverse(), totals, next_due: nextDue, family, proposals, concessions, plans, reminders, behaviour, heads, settings: settings() };
}

r.get("/api/fee-account/student/:id(\\d+)", requireAuth(VIEW.concat(["Teacher", "HOD"])), (req, res) => {
  const a = feeAccount(int(req.params.id));
  if (!a) return res.status(404).json(fail("Student not found", 404));
  const role = req.user.role;
  a.can = { edit: FIN.includes(role), approve: APPROVERS.includes(role), collect: FIN.includes(role) };
  res.json(ok(a));
});

r.get("/api/fee-account/search", requireAuth(VIEW), (req, res) => {
  const q = String(req.query.q || "").trim();
  if (q.length < 2) return res.json(ok({ results: [] }));
  const like = `%${q}%`;
  const rows = all(`SELECT st.id, st.admission_no, st.first_name||' '||COALESCE(st.last_name,'') name, g.name grade, s.name section, gu.full_name guardian, gu.phone,
      (SELECT COALESCE(SUM(balance),0) FROM invoices i WHERE i.student_id=st.id AND i.status<>'Cancelled') due
    FROM students st LEFT JOIN grades g ON g.id=st.grade_id LEFT JOIN sections s ON s.id=st.section_id LEFT JOIN guardians gu ON gu.id=st.guardian_id
    WHERE st.first_name||' '||COALESCE(st.last_name,'') LIKE ? OR st.admission_no LIKE ? OR gu.phone LIKE ? OR gu.full_name LIKE ?
      OR st.id IN (SELECT student_id FROM invoices WHERE invoice_no LIKE ?)
    ORDER BY st.status='Active' DESC, name LIMIT 12`, [like, like, like, like, like]);
  res.json(ok({ results: rows }));
});

/* ---------- edits ---------- */
const errOut = (res, e) => res.status(e.status || 500).json(fail(e.message, e.status || 500));

r.post("/api/fee-account/invoices/:id(\\d+)/adjust", requireAuth(FIN), (req, res) => {
  const inv = get("SELECT * FROM invoices WHERE id=?", [req.params.id]);
  if (!inv) return res.status(404).json(fail("Invoice not found", 404));
  if (inv.status === "Cancelled") return res.status(409).json(fail("This invoice is cancelled", 409));
  const b = req.body || {};
  const kind = String(b.kind || "");
  if (!["charge", "discount", "waiver", "late_fee", "late_fee_waiver"].includes(kind)) return res.status(400).json(fail("Choose what to change: charge, discount, waiver or late-fee waiver"));
  const amount = m2(b.amount);
  if (!(amount > 0)) return res.status(400).json(fail("Enter an amount more than zero"));
  const reason = String(b.reason || "").trim();
  if (reason.length < 4) return res.status(400).json(fail("Give a short reason — it is kept on the student's statement"));
  const head = b.head_id ? get("SELECT * FROM fee_heads WHERE id=?", [int(b.head_id)]) : null;
  const label = String(b.label || "").trim() || (kind === "charge" ? (head?.name || "Additional charge") : kind === "discount" ? `Discount${head ? " — " + head.name : ""}` : kind === "waiver" ? "Fee waiver" : kind === "late_fee" ? "Late fee" : "Late fee waived");
  const s = settings();
  const reduces = !["charge", "late_fee"].includes(kind);
  const needsApproval = reduces && !APPROVERS.includes(req.user.role) && amount > s.auto_approve_limit;
  try {
    if (needsApproval) {
      const n = get("SELECT COUNT(*) c FROM fee_proposals").c + 1;
      const pid = run(`INSERT INTO fee_proposals (proposal_no, student_id, kind, amount, reason, status, created_by, created_at, invoice_id, payload_json)
        VALUES (?,?,?,?,?, 'Pending', ?, datetime('now'), ?, ?)`, [`PROP-${new Date().getFullYear()}-${String(n).padStart(4, "0")}`, inv.student_id, label, amount, reason, req.user.name, inv.id,
        JSON.stringify({ action: "adjust", kind, head_id: head?.id || null, label, amount, reason })]).lastInsertRowid;
      audit(req.user, "FEE_ADJUST_PROPOSED", "invoice", inv.id, { kind, amount, proposal: pid });
      return res.json(ok({ status: "pending_approval", proposal_id: pid, message: `Sent for approval — reductions above ₹${s.auto_approve_limit} need the Principal or School Admin.` }));
    }
    const out = db.transaction(() => applyLine(inv, { kind, head_id: head?.id, label, amount, reason }, req.user))();
    audit(req.user, "FEE_ADJUST", "invoice", inv.id, { kind, amount, reason });
    res.json(ok({ status: "applied", ...out }));
  } catch (e) { errOut(res, e); }
});

r.patch("/api/fee-account/invoices/:id(\\d+)", requireAuth(FIN), (req, res) => {
  const inv = get("SELECT * FROM invoices WHERE id=?", [req.params.id]);
  if (!inv) return res.status(404).json(fail("Invoice not found", 404));
  const b = req.body || {};
  const sets = [], ps = [], changes = {};
  if (b.due_date !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.due_date))) return res.status(400).json(fail("Due date must be YYYY-MM-DD"));
    sets.push("due_date=?"); ps.push(b.due_date); changes.due_date = [inv.due_date, b.due_date];
  }
  if (b.term !== undefined) { sets.push("term=?"); ps.push(String(b.term).trim() || inv.term); changes.term = [inv.term, b.term]; }
  if (b.notes !== undefined) { sets.push("notes=?"); ps.push(String(b.notes)); }
  if (!sets.length) return res.status(400).json(fail("Nothing to change"));
  if ((changes.due_date || changes.term) && String(b.reason || "").trim().length < 4) return res.status(400).json(fail("Give a short reason for the change"));
  run(`UPDATE invoices SET ${sets.join(", ")}, updated_at=datetime('now') WHERE id=?`, [...ps, inv.id]);
  recompute(inv.id);
  if (changes.due_date) run("INSERT INTO fee_ledger_entries (student_id, ref_no, ref_type, debit, credit, memo, posted_at) VALUES (?,?,'due_date_change',0,0,?,datetime('now'))",
    [inv.student_id, inv.invoice_no, `Due date ${inv.due_date} → ${b.due_date}: ${b.reason}`]);
  audit(req.user, "FEE_INVOICE_EDIT", "invoice", inv.id, { changes, reason: b.reason });
  res.json(ok({ invoice: get("SELECT * FROM invoices WHERE id=?", [inv.id]) }));
});

r.post("/api/fee-account/invoices/:id(\\d+)/pay", requireAuth(FIN), (req, res) => {
  const inv = get("SELECT * FROM invoices WHERE id=?", [req.params.id]);
  if (!inv) return res.status(404).json(fail("Invoice not found", 404));
  if (inv.status === "Cancelled") return res.status(409).json(fail("This invoice is cancelled", 409));
  try {
    const out = db.transaction(() => recordPayment(inv, req.body || {}, req.user))();
    audit(req.user, "COLLECT_FEE", "invoice", inv.id, { amount: req.body?.amount, receipt: out.receipt_no });
    res.json(ok(out));
  } catch (e) { errOut(res, e); }
});

/* pay across a student's (or family's) open invoices, oldest first */
r.post("/api/fee-account/student/:id(\\d+)/pay", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  let left = m2(b.amount);
  if (!(left > 0)) return res.status(400).json(fail("Enter an amount more than zero"));
  const ids = b.family ? (feeAccount(int(req.params.id))?.family || []).map(f => f.id) : [int(req.params.id)];
  const open = all(`SELECT * FROM invoices WHERE student_id IN (${ids.map(() => "?").join(",") || "0"}) AND balance > 0.009 AND status<>'Cancelled' ORDER BY due_date, id`, ids);
  const due = m2(open.reduce((t, i) => t + i.balance, 0));
  if (left > due + 0.009) return res.status(400).json(fail(`Amount is more than the total due of ₹${due}`));
  try {
    const receipts = db.transaction(() => {
      const out = [];
      for (const inv of open) {
        if (left <= 0.009) break;
        const amt = m2(Math.min(left, inv.balance));
        out.push({ invoice_no: inv.invoice_no, amount: amt, ...recordPayment(inv, { ...b, amount: amt }, req.user) });
        left = m2(left - amt);
      }
      return out;
    })();
    audit(req.user, "COLLECT_FEE_SPLIT", "student", req.params.id, { amount: b.amount, receipts: receipts.map(x => x.receipt_no), family: !!b.family });
    res.json(ok({ receipts }));
  } catch (e) { errOut(res, e); }
});

r.post("/api/fee-account/payments/:id(\\d+)/cancel", requireAuth(APPROVERS.concat(["Accounts"])), (req, res) => {
  const p = get("SELECT * FROM payments WHERE id=?", [req.params.id]);
  if (!p) return res.status(404).json(fail("Receipt not found", 404));
  if (p.status !== "Success") return res.status(409).json(fail("This receipt is already cancelled", 409));
  const reason = String(req.body?.reason || "").trim();
  if (reason.length < 5) return res.status(400).json(fail("Give the reason for cancelling (e.g. cheque bounced, wrong student)"));
  if (!APPROVERS.includes(req.user.role) && p.paid_at && daysBetween(p.paid_at.slice(0, 10), today()) > 0)
    return res.status(403).json(fail("Accounts can cancel only today's receipts — ask the Principal or School Admin", 403));
  db.transaction(() => {
    run("UPDATE payments SET status='Cancelled', cancelled_reason=?, cancelled_by=?, cancelled_at=datetime('now') WHERE id=?", [reason, req.user.name, p.id]);
    recompute(p.invoice_id);
    run("INSERT INTO fee_ledger_entries (student_id, ref_no, ref_type, debit, credit, memo, posted_at) VALUES (?,?,'payment_cancelled',?,0,?,datetime('now'))", [p.student_id, p.receipt_no, p.amount, `Receipt cancelled: ${reason}`]);
  })();
  try {
    emitPostingEvent({ source_module: "Fee Management", source_id: `receipt-cancel:${p.receipt_no}`, event_type: "fee.receipt_cancelled",
      payload: { amount: p.amount, mode: p.mode, date: today(), narration: `Receipt ${p.receipt_no} cancelled — ${reason}` }, actor: req.user.name });
  } catch (e) { console.warn("[fee-account→ledger]", e.message); }
  audit(req.user, "RECEIPT_CANCELLED", "payment", p.id, { reason, amount: p.amount });
  res.json(ok({ cancelled: true, invoice: get("SELECT * FROM invoices WHERE id=?", [p.invoice_id]) }));
});

/* raise a one-off invoice: uniform, trip, exam re-sit … */
r.post("/api/fee-account/student/:id(\\d+)/invoice", requireAuth(FIN), (req, res) => {
  const st = studentRow(int(req.params.id));
  if (!st) return res.status(404).json(fail("Student not found", 404));
  const b = req.body || {};
  const items = (Array.isArray(b.items) ? b.items : []).map(x => ({ head_id: x.head_id ? int(x.head_id) : null, label: String(x.label || "").trim(), amount: m2(x.amount) })).filter(x => x.amount > 0);
  if (!items.length) return res.status(400).json(fail("Add at least one item with an amount"));
  for (const it of items) if (!it.label) it.label = it.head_id ? get("SELECT name FROM fee_heads WHERE id=?", [it.head_id])?.name || "Charge" : "Charge";
  const due = /^\d{4}-\d{2}-\d{2}$/.test(String(b.due_date || "")) ? b.due_date : new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10);
  const total = m2(items.reduce((t, x) => t + x.amount, 0));
  const out = db.transaction(() => {
    const no = nextNo(`INV-${new Date().getFullYear()}-`, "invoices", "invoice_no");
    const id = run(`INSERT INTO invoices (invoice_no, student_id, structure_id, term, issue_date, due_date, net_amount, paid_amount, balance, status, created_at, notes, base_amount)
      VALUES (?,?,NULL,?,?,?,0,0,0,'Issued',datetime('now'),?,0)`, [no, st.id, String(b.term || "Ad-hoc").trim(), today(), due, b.notes || null]).lastInsertRowid;
    const inv = get("SELECT * FROM invoices WHERE id=?", [id]);
    for (const it of items) applyLine(inv, { kind: "charge", head_id: it.head_id, label: it.label, amount: it.amount, reason: b.notes || "One-off invoice" }, req.user);
    return get("SELECT * FROM invoices WHERE id=?", [id]);
  })();
  audit(req.user, "FEE_INVOICE_CREATED", "invoice", out.id, { total, items: items.length });
  res.json(ok({ invoice: out }));
});

r.post("/api/fee-account/invoices/:id(\\d+)/cancel", requireAuth(APPROVERS), (req, res) => {
  const inv = get("SELECT * FROM invoices WHERE id=?", [req.params.id]);
  if (!inv) return res.status(404).json(fail("Invoice not found", 404));
  if (inv.paid_amount > 0.009) return res.status(409).json(fail("Payments exist on this invoice — cancel the receipts first", 409));
  const reason = String(req.body?.reason || "").trim();
  if (reason.length < 5) return res.status(400).json(fail("Give the reason for cancelling the invoice"));
  run("UPDATE invoices SET status='Cancelled', balance=0, notes=COALESCE(notes||' · ','')||?, updated_at=datetime('now') WHERE id=?", [`Cancelled: ${reason}`, inv.id]);
  try {
    emitPostingEvent({ source_module: "Fee Management", source_id: `invoice-cancel:${inv.invoice_no}`, event_type: "fee.waiver_granted",
      payload: { amount: inv.net_amount, narration: `Invoice ${inv.invoice_no} cancelled — ${reason}`, date: today() }, actor: req.user.name });
  } catch (e) { console.warn("[fee-account→ledger]", e.message); }
  audit(req.user, "FEE_INVOICE_CANCELLED", "invoice", inv.id, { reason });
  res.json(ok({ cancelled: true }));
});

r.post("/api/fee-account/student/:id(\\d+)/instalments", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  const inv = get("SELECT * FROM invoices WHERE id=? AND student_id=?", [int(b.invoice_id), int(req.params.id)]);
  if (!inv) return res.status(404).json(fail("Pick an invoice of this student", 404));
  if (inv.balance <= 0.009) return res.status(400).json(fail("This invoice has nothing left to pay"));
  const parts = Array.isArray(b.instalments) ? b.instalments.map(x => ({ due_date: x.due_date, amount: m2(x.amount) })) : [];
  if (parts.length < 2) return res.status(400).json(fail("A plan needs at least two instalments"));
  if (parts.some(p => !/^\d{4}-\d{2}-\d{2}$/.test(String(p.due_date)) || !(p.amount > 0))) return res.status(400).json(fail("Every instalment needs a date and an amount"));
  const sum = m2(parts.reduce((t, p) => t + p.amount, 0));
  if (Math.abs(sum - inv.balance) > 1) return res.status(400).json(fail(`Instalments add up to ₹${sum}; the open balance is ₹${inv.balance}`));
  run("UPDATE instalment_plans SET status='Replaced' WHERE student_id=? AND term=? AND status='Active'", [inv.student_id, inv.invoice_no]);
  const id = run("INSERT INTO instalment_plans (student_id, term, instalments_json, total, status, created_by, created_at) VALUES (?,?,?,?, 'Active', ?, datetime('now'))",
    [inv.student_id, inv.invoice_no, JSON.stringify(parts), sum, req.user.name]).lastInsertRowid;
  // the invoice is now due on the first instalment date
  run("UPDATE invoices SET due_date=?, notes=COALESCE(notes||' · ','')||? WHERE id=?", [parts[0].due_date, `Instalment plan #${id} (${parts.length} parts)`, inv.id]);
  recompute(inv.id);
  run("INSERT INTO fee_ledger_entries (student_id, ref_no, ref_type, debit, credit, memo, posted_at) VALUES (?,?,'instalment',0,0,?,datetime('now'))", [inv.student_id, inv.invoice_no, `Split into ${parts.length} instalments`]);
  audit(req.user, "FEE_INSTALMENT_PLAN", "invoice", inv.id, { parts: parts.length, sum });
  res.json(ok({ plan_id: id }));
});

function renderMsg(tpl, ctx) {
  return String(tpl || "").replace(/\{(\w+)\}/g, (_, k) => ctx[k] != null ? String(ctx[k]) : `{${k}}`);
}
function reminderCtx(inv) {
  const st = studentRow(inv.student_id) || {};
  return { guardian: st.guardian || "Parent", student: st.name, term: inv.term, balance: `₹${Math.round(inv.balance).toLocaleString("en-IN")}`, due_date: inv.due_date,
    days: inv.due_date ? Math.max(0, daysBetween(inv.due_date, today())) : 0, grace: settings().grace_days, link: `pay.learnx.school/i/${inv.invoice_no}` };
}
r.post("/api/fee-account/student/:id(\\d+)/remind", requireAuth(FIN), (req, res) => {
  const open = all("SELECT * FROM invoices WHERE student_id=? AND balance > 0.009 AND status<>'Cancelled'", [int(req.params.id)]);
  if (!open.length) return res.status(400).json(fail("Nothing is due for this student"));
  const channel = String(req.body?.channel || "WhatsApp");
  const tpl = req.body?.message || "Dear {guardian}, {student}'s fee of {balance} ({term}) is due on {due_date}. Pay online: {link}";
  for (const inv of open) run("INSERT INTO fee_reminders (invoice_id, sent_at, channel, result, message, sent_by) VALUES (?,datetime('now'),?, 'Delivered', ?, ?)", [inv.id, channel, renderMsg(tpl, reminderCtx(inv)), req.user.name]);
  audit(req.user, "FEE_REMINDER", "student", req.params.id, { invoices: open.length, channel });
  res.json(ok({ sent: open.length, preview: renderMsg(tpl, reminderCtx(open[0])) }));
});

/* proposals created here carry a payload; decide them precisely (ahead of the
   legacy handler, which applied every approval to the oldest invoice) */
r.post("/api/finance/fee/proposals/:id/decision", requireAuth(APPROVERS), (req, res, next) => {
  const p = get("SELECT * FROM fee_proposals WHERE id=?", [req.params.id]);
  const payload = J(p?.payload_json, null);
  if (!p || !payload || payload.action !== "adjust") return next();
  if (p.status !== "Pending") return res.status(400).json(fail(`Proposal already ${String(p.status).toLowerCase()}`));
  const note = String(req.body?.note || "").trim();
  if (note.length < 3) return res.status(400).json(fail("A decision note is required"));
  const approve = req.body?.decision === "approve";
  try {
    db.transaction(() => {
      run("UPDATE fee_proposals SET status=?, decided_by=?, decided_at=datetime('now'), decision_note=? WHERE id=?", [approve ? "Approved" : "Declined", req.user.name, note, p.id]);
      if (approve) {
        const inv = get("SELECT * FROM invoices WHERE id=?", [p.invoice_id]);
        if (!inv) throw Object.assign(new Error("The invoice no longer exists"), { status: 409 });
        applyLine(inv, { ...payload, reason: `${payload.reason} (approved: ${note})` }, req.user, p.id);
      }
    })();
    audit(req.user, approve ? "PROPOSAL_APPROVED" : "PROPOSAL_DECLINED", "fee_proposal", p.id, { note });
    res.json(ok({ status: approve ? "Approved" : "Declined" }));
  } catch (e) { errOut(res, e); }
});

/* ---------- approvals inbox: proposals + concessions + refunds in one queue ---------- */
r.get("/api/fee-account/approvals", requireAuth(FIN), (req, res) => {
  const items = [];
  for (const p of all(`SELECT fp.*, st.first_name||' '||COALESCE(st.last_name,'') student, st.admission_no, g.name grade, i.invoice_no
      FROM fee_proposals fp JOIN students st ON st.id=fp.student_id LEFT JOIN grades g ON g.id=st.grade_id LEFT JOIN invoices i ON i.id=fp.invoice_id
      WHERE fp.status='Pending' ORDER BY fp.id`))
    items.push({ type: "proposal", id: p.id, ref: p.proposal_no, title: p.kind, amount: p.amount, student: p.student, student_id: p.student_id, admission_no: p.admission_no, grade: p.grade, invoice_no: p.invoice_no, reason: p.reason, by: p.created_by, at: p.created_at, decide: `/api/finance/fee/proposals/${p.id}/decision` });
  if (has("concessions")) for (const c of all(`SELECT c.*, st.first_name||' '||COALESCE(st.last_name,'') student, st.admission_no, g.name grade FROM concessions c
      JOIN students st ON st.id=c.student_id LEFT JOIN grades g ON g.id=st.grade_id WHERE c.status IN ('Proposed','Pending') ORDER BY c.id`))
    items.push({ type: "concession", id: c.id, ref: c.code, title: `${c.kind} concession (${c.basis === "percent" ? c.value + "%" : "₹" + c.value})`, amount: J(c.impact_json, {})?.annual_impact || (c.basis === "percent" ? null : c.value), student: c.student, student_id: c.student_id, admission_no: c.admission_no, grade: c.grade, reason: c.evidence || c.scope, by: c.proposed_by, at: c.created_at, decide: `/api/finance/v2/concessions/${c.id}/decision` });
  if (has("fee_refunds")) for (const f of all(`SELECT f.*, st.first_name||' '||COALESCE(st.last_name,'') student, st.admission_no, g.name grade FROM fee_refunds f
      JOIN students st ON st.id=f.student_id LEFT JOIN grades g ON g.id=st.grade_id WHERE f.status IN ('Requested','Pending') ORDER BY f.id`))
    items.push({ type: "refund", id: f.id, ref: f.refund_no, title: `Refund · ${f.mode || ""}`.trim(), amount: f.amount, student: f.student, student_id: f.student_id, admission_no: f.admission_no, grade: f.grade, reason: f.reason, by: f.requested_by, at: f.created_at, decide: `/api/finance/v2/fee-refunds/${f.id}/decision` });
  const recent = all(`SELECT fp.proposal_no ref, fp.kind title, fp.amount, fp.status, fp.decided_by, fp.decided_at, fp.decision_note, st.first_name||' '||COALESCE(st.last_name,'') student
    FROM fee_proposals fp JOIN students st ON st.id=fp.student_id WHERE fp.status<>'Pending' ORDER BY fp.decided_at DESC LIMIT 15`);
  res.json(ok({ items, recent, can_decide: APPROVERS.includes(req.user.role), auto_approve_limit: settings().auto_approve_limit }));
});

r.get("/api/fee-account/settings", requireAuth(FIN), (req, res) => res.json(ok({ settings: settings() })));
r.put("/api/fee-account/settings", requireAuth(APPROVERS), (req, res) => {
  const b = req.body || {};
  for (const k of Object.keys(SETTINGS_DEFAULT)) if (b[k] !== undefined) {
    const v = Number(b[k]);
    if (!(v >= 0)) return res.status(400).json(fail(`${k.replace(/_/g, " ")} must be a positive number`));
    run("INSERT INTO fee_account_settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [k, String(v)]);
  }
  audit(req.user, "FEE_SETTINGS", "fee_account_settings", "1", b);
  res.json(ok({ settings: settings() }));
});

/* ---------- dashboard ---------- */
/** The Fee Management dashboard figures — shared with the Finance section dashboards so both always agree. */
export function feeDashboard(term = null) {
  syncStatuses(true);
  const t = today();
  const tw = term ? "AND i.term=?" : "", tp = term ? [term] : [];
  const k = get(`SELECT COALESCE(SUM(net_amount),0) billed, COALESCE(SUM(paid_amount),0) collected, COALESCE(SUM(balance),0) outstanding,
      SUM(CASE WHEN balance>0.009 AND due_date<? THEN 1 ELSE 0 END) overdue_n, COALESCE(SUM(CASE WHEN balance>0.009 AND due_date<? THEN balance END),0) overdue_amt,
      COUNT(DISTINCT CASE WHEN balance>0.009 THEN student_id END) students_due
    FROM invoices i WHERE status<>'Cancelled' ${tw}`, [t, t, ...tp]);
  // Collections = term-fee payments + counter-desk receipts (bnr_receipts), so the fee desk
  // and the cash book report the same money. Cancelled receipts are excluded.
  const COLL = `SELECT paid_at, amount FROM payments WHERE status='Success'
    UNION ALL SELECT receipt_date paid_at, total amount FROM bnr_receipts WHERE status IN ('issued','revised')`;
  const pay = (where, ps) => get(`SELECT COALESCE(SUM(amount),0) v, COUNT(*) n FROM (${COLL}) WHERE ${where}`, ps);
  const todayC = pay("substr(paid_at,1,10)=?", [t]);
  const monthC = pay("substr(paid_at,1,7)=?", [t.slice(0, 7)]);
  const ageing = [["Not yet due", -99999, -1], ["0–30 days", 0, 30], ["31–60 days", 31, 60], ["61–90 days", 61, 90], ["90+ days", 91, 99999]].map(([label, lo, hi]) => {
    const row = get(`SELECT COUNT(*) n, COALESCE(SUM(balance),0) amt FROM invoices i WHERE balance>0.009 AND status<>'Cancelled' ${tw}
      AND CAST(julianday(?) - julianday(due_date) AS INTEGER) BETWEEN ? AND ?`, [...tp, t, lo, hi]);
    return { label, count: row.n, amount: m2(row.amt) };
  });
  const months = [];
  for (let i = 11; i >= 0; i--) { const d = new Date(t); d.setDate(1); d.setMonth(d.getMonth() - i); months.push(d.toISOString().slice(0, 7)); }
  const byMonth = Object.fromEntries(all(`SELECT substr(paid_at,1,7) m, SUM(amount) v, COUNT(*) n FROM (${COLL}) WHERE substr(paid_at,1,7) >= ? GROUP BY 1`, [months[0]]).map(x => [x.m, x]));
  const trend = months.map(m => ({ month: m, amount: m2(byMonth[m]?.v || 0), receipts: byMonth[m]?.n || 0 }));
  const modes = all(`SELECT mode, COUNT(*) n, ROUND(SUM(amount),2) amount FROM payments WHERE status='Success' AND paid_at >= date(?, '-365 day') GROUP BY mode ORDER BY amount DESC`, [t]);
  const grades = all(`SELECT g.id, g.name grade, COUNT(DISTINCT i.student_id) students, ROUND(SUM(i.net_amount),2) billed, ROUND(SUM(i.paid_amount),2) collected, ROUND(SUM(i.balance),2) outstanding,
      SUM(CASE WHEN i.balance>0.009 AND i.due_date<? THEN 1 ELSE 0 END) overdue
    FROM invoices i JOIN students st ON st.id=i.student_id JOIN grades g ON g.id=st.grade_id WHERE i.status<>'Cancelled' ${term ? "AND i.term=?" : "AND i.issue_date >= date(?, '-365 day')"}
    GROUP BY g.id ORDER BY g.id`, [t, ...(term ? [term] : [t])]).map(g => ({ ...g, rate: g.billed ? Math.round(g.collected / g.billed * 1000) / 10 : 0 }));
  const upcoming = all(`SELECT i.id, i.invoice_no, i.due_date, i.balance, i.student_id, st.first_name||' '||COALESCE(st.last_name,'') student, g.name grade
    FROM invoices i JOIN students st ON st.id=i.student_id LEFT JOIN grades g ON g.id=st.grade_id
    WHERE i.balance>0.009 AND i.status<>'Cancelled' AND i.due_date BETWEEN ? AND date(?, '+14 day') ORDER BY i.due_date LIMIT 12`, [t, t]);
  const upcomingTotal = get(`SELECT COUNT(*) n, COALESCE(SUM(balance),0) v FROM invoices WHERE balance>0.009 AND status<>'Cancelled' AND due_date BETWEEN ? AND date(?, '+14 day')`, [t, t]);
  // forecast: chance each open rupee is collected in the next 30 days, by ageing bucket
  const p = [0.85, 0.6, 0.4, 0.25, 0.1];
  const forecast = m2(ageing.reduce((s, b, i) => s + b.amount * p[i], 0));
  const collectors = all(`SELECT COALESCE(u.name,'Online / gateway') name, COUNT(*) n, ROUND(SUM(p.amount),2) amount FROM payments p LEFT JOIN users u ON u.id=p.collected_by
    WHERE p.status='Success' AND substr(p.paid_at,1,10)=? GROUP BY 1 ORDER BY amount DESC`, [t]);
  const terms = all("SELECT term, COUNT(*) n FROM invoices GROUP BY term ORDER BY MIN(issue_date) DESC").map(x => x.term);
  const approvals = get("SELECT COUNT(*) c FROM fee_proposals WHERE status='Pending'").c
    + (has("concessions") ? get("SELECT COUNT(*) c FROM concessions WHERE status IN ('Proposed','Pending')").c : 0)
    + (has("fee_refunds") ? get("SELECT COUNT(*) c FROM fee_refunds WHERE status IN ('Requested','Pending')").c : 0);
  return ({
    kpis: { billed: m2(k.billed), collected: m2(k.collected), outstanding: m2(k.outstanding), rate: k.billed ? Math.round(k.collected / k.billed * 1000) / 10 : 0,
      overdue_count: k.overdue_n || 0, overdue_amount: m2(k.overdue_amt), students_due: k.students_due || 0, today: m2(todayC.v), today_receipts: todayC.n, month: m2(monthC.v), approvals, forecast_30d: forecast },
    ageing, trend, modes, grades, upcoming, upcoming_total: { count: upcomingTotal.n, amount: m2(upcomingTotal.v) }, collectors, terms, term,
  });
}
r.get("/api/fee-account/dashboard", requireAuth(FIN), (req, res) => {
  res.json(ok(feeDashboard(req.query.term ? String(req.query.term) : null)));
});

/* ---------- explainable defaulter risk ---------- */
export function riskRows(limit = 60, gradeId) {
  syncStatuses();
  const t = today();
  const rows = all(`SELECT st.id student_id, st.first_name||' '||COALESCE(st.last_name,'') student, st.admission_no, g.name grade, s.name section, gu.full_name guardian, gu.phone,
      SUM(i.balance) due, MIN(i.due_date) oldest_due, COUNT(*) open_invoices, SUM(i.paid_amount>0.009) partials,
      (SELECT COUNT(*) FROM fee_reminders r JOIN invoices x ON x.id=r.invoice_id WHERE x.student_id=st.id AND r.sent_at >= date(?, '-60 day')) reminders,
      (SELECT MAX(p.paid_at) FROM payments p WHERE p.student_id=st.id AND p.status='Success') last_paid
    FROM invoices i JOIN students st ON st.id=i.student_id LEFT JOIN grades g ON g.id=st.grade_id LEFT JOIN sections s ON s.id=st.section_id LEFT JOIN guardians gu ON gu.id=st.guardian_id
    WHERE i.balance>0.009 AND i.status<>'Cancelled' AND i.due_date < ? ${gradeId ? "AND st.grade_id=" + int(gradeId) : ""}
    GROUP BY st.id ORDER BY due DESC LIMIT 600`, [t, t]);
  // history: share of past invoices paid late
  const hist = Object.fromEntries(all(`SELECT i.student_id, COUNT(*) n, SUM(CASE WHEN (SELECT MAX(p.paid_at) FROM payments p WHERE p.invoice_id=i.id AND p.status='Success') > i.due_date||' 23:59:59' THEN 1 ELSE 0 END) late
    FROM invoices i WHERE i.status='Paid' AND i.student_id IN (${rows.map(r => r.student_id).join(",") || 0}) GROUP BY i.student_id`).map(x => [x.student_id, x]));
  const maxDue = Math.max(1, ...rows.map(r => r.due));
  const out = rows.map(r => {
    const days = Math.max(0, daysBetween(r.oldest_due, t));
    const h = hist[r.student_id];
    const lateShare = h?.n ? h.late / h.n : 0.3;
    const sinceLast = r.last_paid ? daysBetween(r.last_paid.slice(0, 10), t) : 365;
    const factors = [
      { k: "Days overdue", v: Math.min(1, days / 90), w: 35, text: `${days} days past due` },
      { k: "Amount", v: Math.min(1, r.due / maxDue), w: 20, text: `₹${Math.round(r.due).toLocaleString("en-IN")} open` },
      { k: "Payment history", v: lateShare, w: 20, text: h?.n ? `${h.late} of ${h.n} past invoices paid late` : "No payment history" },
      { k: "Ignored reminders", v: Math.min(1, r.reminders / 4), w: 15, text: `${r.reminders} reminder(s) in 60 days` },
      { k: "Silence", v: Math.min(1, sinceLast / 180), w: 10, text: r.last_paid ? `Last paid ${sinceLast} days ago` : "Never paid online/offline here" },
    ];
    const score = Math.round(factors.reduce((t, f) => t + f.v * f.w, 0));
    const segment = score >= 65 ? "Escalate" : score >= 45 ? "At risk" : score >= 25 ? "Needs a nudge" : "Likely to pay";
    const action = segment === "Escalate" ? "Principal call + letter; offer an instalment plan" : segment === "At risk" ? "Accounts to call this week; share payment link" : segment === "Needs a nudge" ? "WhatsApp reminder with payment link" : "Gentle reminder before the weekend";
    const top = [...factors].sort((a, b) => b.v * b.w - a.v * a.w).slice(0, 2).map(f => f.text);
    return { ...r, due: m2(r.due), overdue_days: days, score, segment, action, why: top, factors, paid_late_share: Math.round(lateShare * 100) };
  }).sort((a, b) => b.score - a.score || b.due - a.due);
  return limit ? out.slice(0, limit) : out;
}
r.get("/api/fee-account/risk", requireAuth(FIN), (req, res) => {
  const everyone = riskRows(0, req.query.grade_id);
  const segFilter = req.query.segment ? String(req.query.segment) : null;
  const rows = everyone.filter(x => !segFilter || x.segment === segFilter).slice(0, Math.min(300, int(req.query.limit, 100)));
  const seg = {};
  for (const x of everyone) { seg[x.segment] = seg[x.segment] || { segment: x.segment, count: 0, amount: 0 }; seg[x.segment].count++; seg[x.segment].amount = m2(seg[x.segment].amount + x.due); }
  res.json(ok({ rows, segments: ["Escalate", "At risk", "Needs a nudge", "Likely to pay"].map(s => seg[s] || { segment: s, count: 0, amount: 0 }) }));
});
r.post("/api/fee-account/risk/remind", requireAuth(FIN), (req, res) => {
  const ids = (Array.isArray(req.body?.student_ids) ? req.body.student_ids : []).map(int).filter(Boolean).slice(0, 300);
  if (!ids.length) return res.status(400).json(fail("Pick at least one student"));
  const channel = String(req.body?.channel || "WhatsApp");
  let sent = 0;
  for (const sid of ids) for (const inv of all("SELECT * FROM invoices WHERE student_id=? AND balance>0.009 AND status<>'Cancelled'", [sid])) {
    run("INSERT INTO fee_reminders (invoice_id, sent_at, channel, result, message, sent_by) VALUES (?,datetime('now'),?, 'Delivered', ?, ?)",
      [inv.id, channel, renderMsg("Dear {guardian}, {student}'s fee of {balance} is {days} days overdue. Pay: {link}", reminderCtx(inv)), req.user.name]);
    sent++;
  }
  audit(req.user, "FEE_REMINDER_BULK", "students", ids.join(",").slice(0, 200), { sent, channel });
  res.json(ok({ sent, students: ids.length }));
});

/* ---------- reminder automation ---------- */
function ruleMatches(rule) {
  const t = today();
  return all(`SELECT i.*, st.first_name||' '||COALESCE(st.last_name,'') student, g.name grade FROM invoices i JOIN students st ON st.id=i.student_id LEFT JOIN grades g ON g.id=st.grade_id
    WHERE i.balance >= ? AND i.balance > 0.009 AND i.status<>'Cancelled' AND CAST(julianday(?) - julianday(i.due_date) AS INTEGER) = ?
      AND NOT EXISTS (SELECT 1 FROM fee_reminders r WHERE r.invoice_id=i.id AND r.sent_at >= date(?, '-' || ? || ' day'))
    ORDER BY i.balance DESC`, [rule.min_balance || 0, t, rule.offset_days, t, rule.cooldown_days || 0]);
}
r.get("/api/fee-account/reminder-rules", requireAuth(FIN), (req, res) => {
  seedRules();
  const rules = all("SELECT * FROM fee_reminder_rules ORDER BY offset_days").map(x => {
    const m = ruleMatches(x);
    return { ...x, matches: m.length, amount: m2(m.reduce((t, i) => t + i.balance, 0)), sample: m[0] ? renderMsg(x.template, reminderCtx(m[0])) : renderMsg(x.template, { guardian: "Mrs Sharma", student: "Aarav Sharma", term: "Term 2", balance: "₹14,233", due_date: today(), days: Math.max(0, x.offset_days), grace: settings().grace_days, link: "pay.learnx.school/i/INV-…" }) };
  });
  const log = all(`SELECT r.*, i.invoice_no, st.first_name||' '||COALESCE(st.last_name,'') student, g.name grade, fr.name rule FROM fee_reminders r JOIN invoices i ON i.id=r.invoice_id
    JOIN students st ON st.id=i.student_id LEFT JOIN grades g ON g.id=st.grade_id LEFT JOIN fee_reminder_rules fr ON fr.id=r.rule_id ORDER BY r.id DESC LIMIT 60`);
  const stats = get(`SELECT COUNT(*) sent, COUNT(DISTINCT i.student_id) families,
      SUM(CASE WHEN EXISTS (SELECT 1 FROM payments p WHERE p.invoice_id=r.invoice_id AND p.status='Success' AND p.paid_at > r.sent_at AND p.paid_at <= datetime(r.sent_at, '+7 day')) THEN 1 ELSE 0 END) paid_within_7d
    FROM fee_reminders r JOIN invoices i ON i.id=r.invoice_id WHERE r.sent_at >= date('now','-90 day')`);
  res.json(ok({ rules, log, stats: { ...stats, response_rate: stats.sent ? Math.round((stats.paid_within_7d || 0) / stats.sent * 100) : 0 } }));
});
r.post("/api/fee-account/reminder-rules", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  if (!String(b.name || "").trim()) return res.status(400).json(fail("Give the rule a name"));
  if (!Number.isFinite(Number(b.offset_days))) return res.status(400).json(fail("Days from due date must be a number (negative = before due)"));
  if (!String(b.template || "").trim()) return res.status(400).json(fail("Write the message"));
  const id = run("INSERT INTO fee_reminder_rules (name, offset_days, channel, template, min_balance, cooldown_days, active) VALUES (?,?,?,?,?,?,1)",
    [b.name.trim(), int(b.offset_days), b.channel || "WhatsApp", b.template, Number(b.min_balance) || 0, int(b.cooldown_days, 3)]).lastInsertRowid;
  audit(req.user, "FEE_REMINDER_RULE", "fee_reminder_rules", id, b);
  res.json(ok({ id }));
});
r.put("/api/fee-account/reminder-rules/:id(\\d+)", requireAuth(FIN), (req, res) => {
  const x = get("SELECT * FROM fee_reminder_rules WHERE id=?", [req.params.id]);
  if (!x) return res.status(404).json(fail("Rule not found", 404));
  const b = req.body || {};
  const f = ["name", "offset_days", "channel", "template", "min_balance", "cooldown_days", "active"].filter(k => b[k] !== undefined);
  if (f.length) run(`UPDATE fee_reminder_rules SET ${f.map(k => k + "=?").join(", ")} WHERE id=?`, [...f.map(k => ["offset_days", "cooldown_days", "active"].includes(k) ? int(b[k]) : k === "min_balance" ? Number(b[k]) || 0 : b[k]), x.id]);
  res.json(ok({ saved: true }));
});
r.delete("/api/fee-account/reminder-rules/:id(\\d+)", requireAuth(FIN), (req, res) => {
  run("DELETE FROM fee_reminder_rules WHERE id=?", [req.params.id]);
  res.json(ok({ deleted: true }));
});
r.post("/api/fee-account/reminder-rules/run", requireAuth(FIN), (req, res) => {
  seedRules();
  const only = req.body?.rule_id ? int(req.body.rule_id) : null;
  const rules = all(`SELECT * FROM fee_reminder_rules WHERE active=1 ${only ? "AND id=" + only : ""}`);
  const result = [];
  db.transaction(() => {
    for (const rule of rules) {
      const m = ruleMatches(rule);
      for (const inv of m) run("INSERT INTO fee_reminders (invoice_id, sent_at, channel, result, message, rule_id, sent_by) VALUES (?,datetime('now'),?, 'Delivered', ?, ?, ?)",
        [inv.id, rule.channel, renderMsg(rule.template, reminderCtx(inv)), rule.id, req.user.name]);
      run("UPDATE fee_reminder_rules SET last_run_at=datetime('now'), last_run_count=? WHERE id=?", [m.length, rule.id]);
      result.push({ rule: rule.name, sent: m.length });
    }
  })();
  audit(req.user, "FEE_REMINDER_RUN", "fee_reminder_rules", only || "all", { result });
  res.json(ok({ result, sent: result.reduce((t, x) => t + x.sent, 0) }));
});

/* ---------- late fines (real, posted as invoice lines) ---------- */
r.get("/api/fee-account/late-fines", requireAuth(FIN), (req, res) => {
  const s = settings(), t = today();
  const rows = all(`SELECT i.*, st.first_name||' '||COALESCE(st.last_name,'') student, g.name grade, fs.late_fee_per_day,
      (SELECT COALESCE(SUM(amount),0) FROM invoice_lines l WHERE l.invoice_id=i.id AND l.kind IN ('late_fee','late_fee_waiver')) fined
    FROM invoices i JOIN students st ON st.id=i.student_id LEFT JOIN grades g ON g.id=st.grade_id LEFT JOIN fee_structures fs ON fs.id=i.structure_id
    WHERE i.balance>0.009 AND i.status<>'Cancelled' AND i.due_date < date(?, '-' || ? || ' day') ORDER BY i.due_date`, [t, s.grace_days]).map(i => {
    const days = Math.max(0, daysBetween(i.due_date, t) - s.grace_days);
    const target = Math.min(days * (i.late_fee_per_day ?? 50), s.late_fee_cap);
    return { id: i.id, invoice_no: i.invoice_no, student: i.student, student_id: i.student_id, grade: i.grade, balance: i.balance, days, per_day: i.late_fee_per_day ?? 50, already: m2(i.fined), add: m2(Math.max(0, target - i.fined)) };
  }).filter(x => x.add >= 1);
  res.json(ok({ rows: rows.slice(0, 200), count: rows.length, total: m2(rows.reduce((t, x) => t + x.add, 0)), settings: s }));
});
r.post("/api/fee-account/late-fines/apply", requireAuth(FIN), (req, res) => {
  const s = settings(), t = today();
  const ids = Array.isArray(req.body?.invoice_ids) ? req.body.invoice_ids.map(int) : null;
  let n = 0, total = 0;
  db.transaction(() => {
    const rows = all(`SELECT i.*, fs.late_fee_per_day, (SELECT COALESCE(SUM(amount),0) FROM invoice_lines l WHERE l.invoice_id=i.id AND l.kind IN ('late_fee','late_fee_waiver')) fined
      FROM invoices i LEFT JOIN fee_structures fs ON fs.id=i.structure_id WHERE i.balance>0.009 AND i.status<>'Cancelled' AND i.due_date < date(?, '-' || ? || ' day')`, [t, s.grace_days]);
    for (const i of rows) {
      if (ids && !ids.includes(i.id)) continue;
      const days = Math.max(0, daysBetween(i.due_date, t) - s.grace_days);
      const add = m2(Math.max(0, Math.min(days * (i.late_fee_per_day ?? 50), s.late_fee_cap) - i.fined));
      if (add < 1) continue;
      applyLine(i, { kind: "late_fee", head_id: get("SELECT id FROM fee_heads WHERE code='LTF'")?.id, label: `Late fee (${days} days)`, amount: add, reason: `₹${i.late_fee_per_day ?? 50}/day after ${s.grace_days}-day grace, capped at ₹${s.late_fee_cap}` }, req.user);
      n++; total += add;
    }
  })();
  audit(req.user, "APPLY_LATE_FINES", "invoices", "batch", { invoices: n, total });
  res.json(ok({ applied: n, total: m2(total) }));
});

/* ---------- invoice generation wizard ---------- */
function genPlan(b) {
  const term = String(b.term || "").trim();
  const gradeIds = (Array.isArray(b.grade_ids) ? b.grade_ids : []).map(int).filter(Boolean);
  const plan = [];
  for (const gid of gradeIds) {
    const g = get("SELECT id, name FROM grades WHERE id=?", [gid]);
    const struct = get("SELECT * FROM fee_structures WHERE grade_id=? AND term=? AND COALESCE(status,'Active')='Active' ORDER BY id DESC LIMIT 1", [gid, term]);
    const students = all("SELECT id FROM students WHERE grade_id=? AND status='Active'", [gid]);
    if (!struct) { plan.push({ grade_id: gid, grade: g?.name, structure: null, students: students.length, create: 0, skip: 0, amount: 0, problem: `No ${term} fee structure for ${g?.name}` }); continue; }
    const heads = get("SELECT COALESCE(SUM(amount),0) v FROM fee_structure_heads WHERE structure_id=?", [struct.id]).v;
    const per = m2(heads * (struct.billing_percent ?? 100) / 100);
    const existing = new Set(all("SELECT student_id FROM invoices WHERE structure_id=? AND status<>'Cancelled'", [struct.id]).map(x => x.student_id));
    const create = students.filter(s => !existing.has(s.id));
    plan.push({ grade_id: gid, grade: g?.name, structure_id: struct.id, structure: struct.name, per_student: per, students: students.length, create: create.length, skip: students.length - create.length, amount: m2(per * create.length), ids: create.map(s => s.id) });
  }
  return plan;
}
r.post("/api/fee-account/generate/preview", requireAuth(FIN), (req, res) => {
  const plan = genPlan(req.body || {});
  res.json(ok({ plan: plan.map(({ ids, ...p }) => p), total: m2(plan.reduce((t, p) => t + p.amount, 0)), invoices: plan.reduce((t, p) => t + p.create, 0) }));
});
r.post("/api/fee-account/generate/commit", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.due_date || ""))) return res.status(400).json(fail("Pick the due date"));
  const plan = genPlan(b);
  let created = 0, total = 0;
  db.transaction(() => {
    for (const p of plan) {
      if (!p.structure_id) continue;
      for (const sid of p.ids) {
        const no = nextNo(`INV-${new Date().getFullYear()}-`, "invoices", "invoice_no");
        run(`INSERT INTO invoices (invoice_no, student_id, structure_id, term, issue_date, due_date, net_amount, paid_amount, balance, status, created_at, base_amount)
          VALUES (?,?,?,?,?,?,?,0,?,'Issued',datetime('now'),?)`, [no, sid, p.structure_id, String(b.term), b.issue_date || today(), b.due_date, p.per_student, p.per_student, p.per_student]);
        created++; total += p.per_student;
      }
    }
  })();
  if (created) try {
    emitPostingEvent({ source_module: "Fee Management", source_id: `generate:${String(b.term)}:${(b.grade_ids || []).join("-")}:${Date.now()}`, event_type: "fee.charge_raised",
      payload: { amount: m2(total), narration: `${created} ${b.term} invoices raised`, date: today() }, actor: req.user.name });
  } catch (e) { console.warn("[fee-account→ledger]", e.message); }
  audit(req.user, "GENERATE_INVOICES", "fee_structures", (b.grade_ids || []).join(","), { created, total, term: b.term });
  res.json(ok({ created, total: m2(total) }));
});
r.get("/api/fee-account/generate/options", requireAuth(FIN), (req, res) => {
  res.json(ok({
    grades: all("SELECT id, name FROM grades ORDER BY id"),
    terms: all("SELECT DISTINCT term FROM fee_structures ORDER BY term").map(x => x.term),
  }));
});

/* ---------- reports (JSON or CSV) ---------- */
const REPORTS = {
  "collection-register": { title: "Daily collection register", run: (q) => all(`SELECT substr(p.paid_at,1,10) date, p.receipt_no, st.admission_no, st.first_name||' '||COALESCE(st.last_name,'') student, g.name grade, i.invoice_no, p.mode, p.reference, p.amount, COALESCE(u.name,'Online') collected_by, p.status
      FROM payments p JOIN students st ON st.id=p.student_id LEFT JOIN grades g ON g.id=st.grade_id LEFT JOIN invoices i ON i.id=p.invoice_id LEFT JOIN users u ON u.id=p.collected_by
      WHERE substr(p.paid_at,1,10) BETWEEN ? AND ? ${q.grade_id ? "AND st.grade_id=" + int(q.grade_id) : ""} ORDER BY p.paid_at DESC LIMIT 5000`, [q.from, q.to]) },
  "outstanding": { title: "Outstanding & ageing (student-wise)", run: (q) => all(`SELECT st.admission_no, st.first_name||' '||COALESCE(st.last_name,'') student, g.name grade, s.name section, gu.full_name guardian, gu.phone,
      COUNT(*) invoices, ROUND(SUM(i.balance),2) outstanding, MIN(i.due_date) oldest_due, CAST(julianday(date('now')) - julianday(MIN(i.due_date)) AS INTEGER) days_overdue
      FROM invoices i JOIN students st ON st.id=i.student_id LEFT JOIN grades g ON g.id=st.grade_id LEFT JOIN sections s ON s.id=st.section_id LEFT JOIN guardians gu ON gu.id=st.guardian_id
      WHERE i.balance>0.009 AND i.status<>'Cancelled' ${q.grade_id ? "AND st.grade_id=" + int(q.grade_id) : ""} GROUP BY st.id ORDER BY outstanding DESC LIMIT 5000`) },
  "head-wise": { title: "Fee head-wise billing", run: () => all(`SELECT fh.name head, COUNT(DISTINCT i.id) invoices, ROUND(SUM(fsh.amount * COALESCE(fs.billing_percent,100)/100),2) billed
      FROM invoices i JOIN fee_structures fs ON fs.id=i.structure_id JOIN fee_structure_heads fsh ON fsh.structure_id=fs.id JOIN fee_heads fh ON fh.id=fsh.head_id
      WHERE i.status<>'Cancelled' AND i.issue_date >= date('now','-365 day') GROUP BY fh.id
      UNION ALL SELECT 'Adjustments: ' || kind, COUNT(DISTINCT invoice_id), ROUND(SUM(amount),2) FROM invoice_lines GROUP BY kind`) },
  "grade-wise": { title: "Grade-wise collection", run: () => all(`SELECT g.name grade, COUNT(DISTINCT i.student_id) students, ROUND(SUM(i.net_amount),2) billed, ROUND(SUM(i.paid_amount),2) collected, ROUND(SUM(i.balance),2) outstanding,
      ROUND(100.0*SUM(i.paid_amount)/NULLIF(SUM(i.net_amount),0),1) rate FROM invoices i JOIN students st ON st.id=i.student_id JOIN grades g ON g.id=st.grade_id
      WHERE i.status<>'Cancelled' AND i.issue_date >= date('now','-365 day') GROUP BY g.id ORDER BY g.id`) },
  "mode-wise": { title: "Payment mode summary", run: (q) => all(`SELECT mode, COUNT(*) receipts, ROUND(SUM(amount),2) amount FROM payments WHERE status='Success' AND substr(paid_at,1,10) BETWEEN ? AND ? GROUP BY mode ORDER BY amount DESC`, [q.from, q.to]) },
  "adjustments": { title: "Concessions, waivers & adjustments register", run: (q) => all(`SELECT substr(l.created_at,1,10) date, i.invoice_no, st.admission_no, st.first_name||' '||COALESCE(st.last_name,'') student, g.name grade, l.kind, l.label, l.amount, l.reason, l.created_by
      FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id JOIN students st ON st.id=i.student_id LEFT JOIN grades g ON g.id=st.grade_id
      WHERE substr(l.created_at,1,10) BETWEEN ? AND ? ORDER BY l.id DESC LIMIT 5000`, [q.from, q.to]) },
  "cancelled-receipts": { title: "Cancelled receipts", run: () => all(`SELECT p.receipt_no, substr(p.paid_at,1,10) paid_on, st.first_name||' '||COALESCE(st.last_name,'') student, p.amount, p.mode, p.cancelled_reason, p.cancelled_by, p.cancelled_at
      FROM payments p JOIN students st ON st.id=p.student_id WHERE p.status='Cancelled' ORDER BY p.cancelled_at DESC LIMIT 2000`) },
  "reminders": { title: "Reminder log", run: (q) => all(`SELECT substr(r.sent_at,1,16) sent_at, i.invoice_no, st.first_name||' '||COALESCE(st.last_name,'') student, r.channel, r.result, r.sent_by, r.message
      FROM fee_reminders r JOIN invoices i ON i.id=r.invoice_id JOIN students st ON st.id=i.student_id WHERE substr(r.sent_at,1,10) BETWEEN ? AND ? ORDER BY r.id DESC LIMIT 5000`, [q.from, q.to]) },
};
r.get("/api/fee-account/reports", requireAuth(FIN), (req, res) => res.json(ok({ reports: Object.entries(REPORTS).map(([key, v]) => ({ key, title: v.title })), grades: all("SELECT id, name FROM grades ORDER BY id") })));
r.get("/api/fee-account/reports/:key", requireAuth(FIN), (req, res) => {
  const rep = REPORTS[req.params.key];
  if (!rep) return res.status(404).json(fail("Unknown report", 404));
  const q = { from: /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from)) ? req.query.from : new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10),
    to: /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to)) ? req.query.to : today(), grade_id: req.query.grade_id };
  const rows = rep.run(q);
  if (req.query.format === "csv") {
    const keys = rows.length ? Object.keys(rows[0]) : [];
    const esc = (v) => v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${req.params.key}-${q.from}-to-${q.to}.csv"`);
    return res.send("﻿" + [keys.join(","), ...rows.map(r => keys.map(k => esc(r[k])).join(","))].join("\n"));
  }
  const numeric = rows.length ? Object.keys(rows[0]).filter(k => rows.every(r => r[k] == null || typeof r[k] === "number") && /amount|billed|collected|outstanding/.test(k)) : [];
  const totals = Object.fromEntries(numeric.map(k => [k, m2(rows.reduce((t, r) => t + (r[k] || 0), 0))]));
  res.json(ok({ title: rep.title, rows, totals, from: q.from, to: q.to }));
});

/* used by other modules (transport, hostel …) to bill onto the student's account */
export function addInvoiceLine(invoiceId, line, user) {
  const inv = get("SELECT * FROM invoices WHERE id=?", [invoiceId]);
  if (!inv) throw Object.assign(new Error("Invoice not found"), { status: 404 });
  return applyLine(inv, line, user);
}
export function openInvoicesOf(studentId) {
  return all("SELECT id, invoice_no, term, balance, due_date FROM invoices WHERE student_id=? AND status NOT IN ('Cancelled','Paid','Waived') ORDER BY due_date DESC", [studentId]);
}
export default r;
