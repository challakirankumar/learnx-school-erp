// BNR v3 P3 — Finance automation cluster (Prompt M14): B27 bulk print receipts,
// B28 statements of account (single + bulk + consent-aware send), B29 payment
// plans, B24 Fee Policy Engine (staged batch → approve → post once) and B26
// unallocated-payments queue (W2 statement lines matched with confidence →
// accountant confirms → ONE receipt through the shared writer).
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, getSetting } from "../lib/db.js";
import {
  headBalances, holderInfo, receiptDetail, amountInWords, schoolMeta, AY,
  insertReceiptTx, allocateOldestFirst, nextReceiptNo, SETTLEMENT_BANK, guardianConsent,
} from "./bnrFinance.js";

const r = Router();
const FIN = ["School Admin", "Principal", "Accounts", "Accountant"];
const COLLECT = ["School Admin", "Principal", "Accounts", "Accountant", "Cashier", "Front Office"];
const clean = (v) => String(v ?? "").trim();
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const nowLocal = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const inr = (n) => `₹${r2(n).toLocaleString("en-IN")}`;

try {
  run(`CREATE TABLE IF NOT EXISTS bnr_fee_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT, holder_type TEXT NOT NULL, holder_id INTEGER NOT NULL,
    total REAL NOT NULL, instalments_json TEXT NOT NULL, status TEXT DEFAULT 'pending',
    reject_reason TEXT, created_by TEXT, created_at TEXT DEFAULT (datetime('now')),
    approved_by TEXT, approved_at TEXT)`);
  run(`CREATE TABLE IF NOT EXISTS bnr_policy_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, rule TEXT NOT NULL, status TEXT DEFAULT 'staged',
    summary_json TEXT, staged_json TEXT, created_by TEXT, created_at TEXT DEFAULT (datetime('now')),
    approved_by TEXT, approved_at TEXT)`);
} catch (e) { console.warn("[bnrP3] boot:", e.message); }

/* ============ B27 — bulk print receipts: date/user/class selection → one job ============ */
r.post("/api/bnr/receipts/bulk-print", requireAuth(COLLECT), (req, res) => {
  const b = req.body || {};
  const from = clean(b.from), to = clean(b.to);
  if (!from || !to) return res.status(400).json(fail("from and to dates are required"));
  let where = "rc.receipt_date BETWEEN ? AND ? AND rc.status!='cancelled'", params = [from, to];
  if (b.user) { where += " AND rc.collected_by_name=?"; params.push(clean(b.user)); }
  if (b.grade_id) { where += " AND rc.holder_type='student' AND rc.holder_id IN (SELECT id FROM students WHERE grade_id=?)"; params.push(+b.grade_id); }
  const rows = all(`SELECT rc.id FROM bnr_receipts rc WHERE ${where} ORDER BY rc.receipt_date, rc.id LIMIT 100`, params);
  const school = schoolMeta(), ay = AY();
  const receipts = rows.map((x) => {
    const d = receiptDetail(x.id);
    run("UPDATE bnr_receipts SET printed_count=printed_count+1 WHERE id=?", [x.id]); // a bulk print IS a print
    return {
      receipt: { ...d, printed_count: d.printed_count + 1 },
      copies: ["STUDENT COPY", "UPI / OFFICE COPY"],
      duplicate: true, // B27: bulk reprints carry the DUPLICATE watermark
      amount_in_words: amountInWords(d.total),
      school, academic_year: ay.name, verify_url: `/verify/receipt/${d.verify_token}`,
    };
  });
  audit(req.user, "BULK_PRINT_RECEIPTS", "bnr_receipt", 0, { from, to, count: receipts.length, user: b.user || null, grade_id: b.grade_id || null });
  res.json(ok({ count: receipts.length, receipts, note: "One print job — every sheet is a 2-up A4 with the DUPLICATE mark (B27)." }));
});

/* ============ B28 — statements of account (single + bulk + consent-aware send) ============ */
function statementLines(holderType, holderId, from, to) {
  const holder = holderInfo(holderType, holderId);
  if (!holder) return null;
  const charges = all(`SELECT fa.id, fa.due_date, fa.amount, fa.reason, fh.name head
    FROM bnr_fee_assignments fa JOIN fee_heads fh ON fh.id=fa.fee_head_id
    WHERE fa.holder_type=? AND fa.holder_id=? AND fa.status='active'
      AND substr(COALESCE(fa.due_date, fa.created_at), 1, 10) BETWEEN ? AND ?
    ORDER BY COALESCE(fa.due_date, fa.created_at)`, [holderType, holderId, from, to])
    .map((x) => ({ date: String(x.due_date || x.created_at || from).slice(0, 10), kind: "charge", ref: `FA-${x.id}`, detail: x.reason || x.head, amount: r2(x.amount) }));
  const payments = all(`SELECT rc.receipt_no, rc.receipt_date, rc.total, rc.revision, rc.status
    FROM bnr_receipts rc WHERE rc.holder_type=? AND rc.holder_id=? AND rc.status!='cancelled' AND rc.receipt_date BETWEEN ? AND ?
    ORDER BY rc.receipt_date`, [holderType, holderId, from, to])
    .map((x) => ({ date: x.receipt_date, kind: "payment", ref: x.receipt_no + (x.revision > 1 ? ` R${x.revision}` : ""), detail: `Receipt (${x.status})`, amount: -r2(x.total) }));
  const discounts = all(`SELECT dg.amount, dg.granted_at, dg.remarks, fh.name head
    FROM bnr_discount_grants dg LEFT JOIN fee_heads fh ON fh.id=dg.fee_head_id
    WHERE dg.holder_type=? AND dg.holder_id=? AND substr(COALESCE(dg.granted_at, dg.id), 1, 10) BETWEEN ? AND ?
    ORDER BY dg.granted_at`, [holderType, holderId, from, to])
    .map((x) => ({ date: String(x.granted_at || from).slice(0, 10), kind: "discount", ref: "DISC", detail: x.remarks || `Discount ${x.head || ""}`, amount: -r2(x.amount) }));
  const lines = [...charges, ...payments, ...discounts].sort((a, b) => a.date.localeCompare(b.date));
  // opening = net of everything BEFORE `from`
  const prior = get(`SELECT
      (SELECT COALESCE(SUM(amount),0) FROM bnr_fee_assignments WHERE holder_type=? AND holder_id=? AND status='active' AND substr(COALESCE(due_date, created_at),1,10) < ?)
      - (SELECT COALESCE(SUM(total),0) FROM bnr_receipts WHERE holder_type=? AND holder_id=? AND status!='cancelled' AND receipt_date < ?)
      - (SELECT COALESCE(SUM(amount),0) FROM bnr_discount_grants WHERE holder_type=? AND holder_id=? AND substr(COALESCE(granted_at, ?),1,10) < ?) net`,
    [holderType, holderId, from, holderType, holderId, from, holderType, holderId, "2000-01-01", from]).net;
  const closing = r2(prior + lines.reduce((s, l) => s + l.amount, 0));
  return { holder, period: { from, to }, opening: r2(prior), lines, closing,
    totals: { charged: r2(lines.filter(l => l.kind === "charge").reduce((s, l) => s + l.amount, 0)),
      paid: r2(-lines.filter(l => l.kind === "payment").reduce((s, l) => s + l.amount, 0)),
      discounts: r2(-lines.filter(l => l.kind === "discount").reduce((s, l) => s + l.amount, 0)) } };
}
r.get("/api/bnr/statements/:holderType/:holderId(\\d+)", requireAuth(COLLECT), (req, res) => {
  const st = statementLines(clean(req.params.holderType), +req.params.holderId, clean(req.query.from) || "2000-01-01", clean(req.query.to) || new Date().toISOString().slice(0, 10));
  if (!st) return res.status(404).json(fail("Holder not found", 404));
  res.json(ok(st));
});
r.post("/api/bnr/statements/bulk", requireAuth(FIN), (req, res) => {
  const b = req.body || {};
  if (!b.grade_id) return res.status(400).json(fail("grade_id is required for a bulk statement run"));
  const from = clean(b.from) || "2000-01-01", to = clean(b.to) || new Date().toISOString().slice(0, 10);
  const students = all(`SELECT s.id FROM students s WHERE s.grade_id=? AND s.status='Active' ORDER BY s.id LIMIT 500`, [+b.grade_id]);
  const statements = students.map((s) => {
    const st = statementLines("student", s.id, from, to);
    return { holder: st.holder, opening: st.opening, ...st.totals, closing: st.closing };
  });
  audit(req.user, "BULK_STATEMENTS", "report_run", 0, { grade_id: +b.grade_id, count: statements.length, from, to });
  res.json(ok({ statements, count: statements.length, from, to, note: "Bulk generation per class — print or send each with preview + consent (B28)." }));
});
/* send: preview → consent → send (no identical re-send the same day, audited) */
function renderStatementMessage(st) {
  const t = get("SELECT * FROM comm_templates WHERE code='bnr_fee_reminder'");
  const body = `Dear ${st.holder.guardian || "Parent"}, statement of account for ${st.holder.name} (${st.holder.code}): opening ${inr(st.opening)}, charged ${inr(st.totals.charged)}, paid ${inr(st.totals.paid)}, discounts ${inr(st.totals.discounts)}, closing balance ${inr(st.closing)} as of ${st.period.to}. — ${schoolMeta().name}`;
  return { template: t?.code || "adhoc", subject: `Fee statement — ${st.holder.name} · ${schoolMeta().name}`, body, channels: t?.channels || "WhatsApp,Email,SMS" };
}
r.post("/api/bnr/statements/:holderType/:holderId(\\d+)/send-preview", requireAuth(COLLECT), (req, res) => {
  const st = statementLines(clean(req.params.holderType), +req.params.holderId, clean(req.body?.from) || "2000-01-01", clean(req.body?.to) || new Date().toISOString().slice(0, 10));
  if (!st) return res.status(404).json(fail("Holder not found", 404));
  const message = renderStatementMessage(st);
  const consent = guardianConsent(clean(req.params.holderType), +req.params.holderId);
  res.json(ok({ statement: st, message, consent, note: consent.status === "dnd" ? "The parent has opted out of every message channel — sending is blocked (Consent Vault)." : `Consent Vault: ${consent.allowed_channels.join(", ")}.` }));
});
r.post("/api/bnr/statements/:holderType/:holderId(\\d+)/send", requireAuth(COLLECT), (req, res) => {
  const holderType = clean(req.params.holderType), holderId = +req.params.holderId;
  if (!clean(req.body?.previewed)) return res.status(409).json(fail("Preview the statement before sending it (ground rule 7)", 409));
  const today = todayLocal();
  const dup = get("SELECT 1 FROM audit_log WHERE action='SEND_STATEMENT' AND entity=? AND entity_id=? AND substr(created_at,1,10)=? ", [`bnr_holder:${holderType}`, holderId, today]);
  if (dup) return res.status(409).json(fail("A statement was already sent to this parent today — no duplicate sends", 409));
  const consent = guardianConsent(holderType, holderId);
  if (!consent.allowed_channels.length) return res.status(409).json(fail("The parent has opted out of every message channel (Consent Vault)", 409));
  const st = statementLines(holderType, holderId, clean(req.body?.from) || "2000-01-01", clean(req.body?.to) || today);
  const message = renderStatementMessage(st);
  run(`INSERT INTO notifications (user_id, title, body, kind, payload_json) VALUES (?,?,?,?,?)`,
    [req.user?.id ?? 0, message.subject, message.body, "statement", JSON.stringify({ holder_type: holderType, holder_id: holderId, channels: consent.allowed_channels })]);
  audit(req.user, "SEND_STATEMENT", `bnr_holder:${holderType}`, holderId, { channels: consent.allowed_channels.join(","), closing: st.closing });
  res.json(ok({ sent: true, channels: consent.allowed_channels.join(",") }));
});
function todayLocal() { return new Date().toISOString().slice(0, 10); }

/* ============ B29 — payment plans: split dues into approved instalments ============ */
r.get("/api/bnr/fee-plans", requireAuth(COLLECT), (req, res) => {
  const where = req.query.holder_id ? "WHERE p.holder_type=? AND p.holder_id=?" : "";
  const params = req.query.holder_id ? [String(req.query.holder_type || "student"), +req.query.holder_id] : [];
  const plans = all(`SELECT p.*, (SELECT first_name||' '||COALESCE(last_name,'') FROM students WHERE id=p.holder_id) student
    FROM bnr_fee_plans p ${where} ORDER BY p.id DESC LIMIT 100`, params)
    .map(p => ({ ...p, instalments: JSON.parse(p.instalments_json || "[]") }));
  res.json(ok({ plans }));
});
r.post("/api/bnr/fee-plans", requireAuth(COLLECT), (req, res) => {
  const b = req.body || {};
  const holderType = clean(b.holder_type) || "student", holderId = +b.holder_id;
  if (!holderId) return res.status(400).json(fail("holder_id is required"));
  const instalments = (Array.isArray(b.instalments) ? b.instalments : []).map(i => ({ due_date: clean(i.due_date), amount: r2(i.amount) })).filter(i => i.due_date && i.amount > 0);
  if (instalments.length < 2) return res.status(400).json(fail("A plan needs at least two instalments with dates and amounts"));
  const due = headBalances(holderType, holderId).totals.outstanding;
  const total = r2(instalments.reduce((s, i) => s + i.amount, 0));
  if (Math.abs(total - due) > 0.01) return res.status(400).json(fail(`Instalments must sum to the outstanding ${inr(due)} (got ${inr(total)})`));
  if (get("SELECT 1 FROM bnr_fee_plans WHERE holder_type=? AND holder_id=? AND status IN ('pending','approved')", [holderType, holderId])) {
    return res.status(409).json(fail("An active plan already exists for this student", 409));
  }
  const id = run("INSERT INTO bnr_fee_plans (holder_type, holder_id, total, instalments_json, status, created_by) VALUES (?,?,?,?,'pending',?)",
    [holderType, holderId, total, JSON.stringify(instalments), req.user?.name || "System"]).lastInsertRowid;
  audit(req.user, "CREATE_FEE_PLAN", "bnr_fee_plan", Number(id), { holder: `${holderType}:${holderId}`, total, instalments: instalments.length });
  res.json(ok({ plan: { ...get("SELECT * FROM bnr_fee_plans WHERE id=?", [id]), instalments } }));
});
r.post("/api/bnr/fee-plans/:id(\\d+)/approve", requireAuth(FIN), (req, res) => {
  const p = get("SELECT * FROM bnr_fee_plans WHERE id=?", [+req.params.id]);
  if (!p) return res.status(404).json(fail("Plan not found", 404));
  if (p.status !== "pending") return res.status(400).json(fail(`Plan is already ${p.status}`));
  run("UPDATE bnr_fee_plans SET status='approved', approved_by=?, approved_at=? WHERE id=?", [req.user?.name, nowLocal(), p.id]);
  audit(req.user, "APPROVE_FEE_PLAN", "bnr_fee_plan", p.id, { holder: `${p.holder_type}:${p.holder_id}`, total: p.total });
  res.json(ok({ plan: get("SELECT * FROM bnr_fee_plans WHERE id=?", [p.id]) }));
});
r.post("/api/bnr/fee-plans/:id(\\d+)/reject", requireAuth(FIN), (req, res) => {
  const p = get("SELECT * FROM bnr_fee_plans WHERE id=?", [+req.params.id]);
  if (!p) return res.status(404).json(fail("Plan not found", 404));
  if (p.status !== "pending") return res.status(400).json(fail(`Plan is already ${p.status}`));
  if (!clean(req.body?.reason)) return res.status(400).json(fail("A reject reason is required"));
  run("UPDATE bnr_fee_plans SET status='rejected', reject_reason=? WHERE id=?", [clean(req.body.reason), p.id]);
  audit(req.user, "REJECT_FEE_PLAN", "bnr_fee_plan", p.id, { reason: clean(req.body.reason) });
  res.json(ok({ plan: get("SELECT * FROM bnr_fee_plans WHERE id=?", [p.id]) }));
});

/* ============ B24 — Fee Policy Engine: staged batch → approve → post ONCE ============ */
/* Rules evaluated on live data only. v1: sibling % (guardians with 2+ active
   students with dues) — the discount stages against each sibling's Tuition
   balance. Nothing posts until the batch is approved; approval posts once. */
r.post("/api/bnr/fee-policies/run", requireAuth(FIN), (req, res) => {
  const rule = clean(req.body?.rule) || "sibling";
  if (rule !== "sibling") return res.status(400).json(fail(`Unknown rule "${rule}" — v1 ships the sibling % rule`));
  const pct = Math.max(0, Math.min(100, Number(getSetting("bnr.policy.sibling_pct")) || 5));
  const families = all(`SELECT gu.id gid, COUNT(*) kids FROM students s JOIN guardians gu ON gu.id=s.guardian_id
    WHERE s.status='Active' GROUP BY gu.id HAVING kids >= 2 LIMIT 200`);
  const staged = [];
  for (const fam of families) {
    const kids = all(`SELECT s.id FROM students s WHERE s.guardian_id=? AND s.status='Active' ORDER BY s.admission_date DESC`, [fam.gid]);
    for (const kid of kids) {
      const { heads, totals } = headBalances("student", kid.id);
      const tui = heads.find(h => h.code === "TUI" && h.balance > 0.01);
      if (!tui) continue;
      staged.push({ holder_type: "student", holder_id: kid.id, fee_head_id: tui.fee_head_id,
        head: tui.head, balance: tui.balance, pct, amount: r2(tui.balance * pct / 100) });
    }
  }
  if (clean(req.body?.dry_run) !== false && req.body?.dry_run !== false) {
    return res.json(ok({ rule, dry_run: true, pct, families: families.length, staged_count: staged.length,
      staged_total: r2(staged.reduce((s, x) => s + x.amount, 0)), staged: staged.slice(0, 25),
      note: "Dry run — nothing is posted. Approve a staged batch to create the discounts once (B24/BT3)." }));
  }
  const id = run("INSERT INTO bnr_policy_runs (rule, status, summary_json, staged_json, created_by) VALUES (?,?,?,?,?)",
    [rule, "staged", JSON.stringify({ pct, families: families.length, staged_count: staged.length, staged_total: r2(staged.reduce((s, x) => s + x.amount, 0)) }),
     JSON.stringify(staged), req.user?.name || "System"]).lastInsertRowid;
  audit(req.user, "POLICY_RUN", "bnr_policy_run", Number(id), { rule, pct, staged: staged.length });
  res.json(ok({ run: get("SELECT * FROM bnr_policy_runs WHERE id=?", [id]), staged_count: staged.length,
    staged_total: r2(staged.reduce((s, x) => s + x.amount, 0)),
    note: "Batch staged for review — approval posts each discount exactly once (B24)." }));
});
r.get("/api/bnr/fee-policies/runs", requireAuth(FIN), (req, res) => {
  const runs = all("SELECT * FROM bnr_policy_runs ORDER BY id DESC LIMIT 20").map(x => ({ ...x, summary: JSON.parse(x.summary_json || "{}"), staged: JSON.parse(x.staged_json || "[]").length }));
  res.json(ok({ runs }));
});
r.post("/api/bnr/fee-policies/runs/:id(\\d+)/approve", requireAuth(["School Admin", "Principal", "Accounts", "Accountant"]), (req, res) => {
  const run = get("SELECT * FROM bnr_policy_runs WHERE id=?", [+req.params.id]);
  if (!run) return res.status(404).json(fail("Policy run not found", 404));
  if (run.status !== "staged") return res.status(400).json(fail(`Run is already ${run.status}`));
  const staged = JSON.parse(run.staged_json || "[]");
  let posted = 0;
  for (const s of staged) {
    // idempotent per run: one grant per (run, holder, head)
    const exists = get("SELECT 1 FROM bnr_discount_grants WHERE holder_type=? AND holder_id=? AND fee_head_id=? AND remarks LIKE ?",
      [s.holder_type, s.holder_id, s.fee_head_id, `%policy run #${run.id}%`]);
    if (exists) continue;
    run(`INSERT INTO bnr_discount_grants (holder_type, holder_id, fee_head_id, discount_id, amount, remarks, granted_by, granted_at)
      VALUES (?,?,?,?,?,?,?,?)`,
      [s.holder_type, s.holder_id, s.fee_head_id, null, s.amount, `Sibling ${s.pct}% — policy run #${run.id} (B24)`, req.user?.name, nowLocal()]);
    posted++;
  }
  run("UPDATE bnr_policy_runs SET status='posted', approved_by=?, approved_at=? WHERE id=?", [req.user?.name, nowLocal(), run.id]);
  audit(req.user, "POLICY_APPROVE", "bnr_policy_run", run.id, { posted, skipped: staged.length - posted });
  res.json(ok({ posted, skipped: staged.length - posted, run: get("SELECT * FROM bnr_policy_runs WHERE id=?", [run.id]) }));
});
r.post("/api/bnr/fee-policies/runs/:id(\\d+)/reject", requireAuth(FIN), (req, res) => {
  const run = get("SELECT * FROM bnr_policy_runs WHERE id=?", [+req.params.id]);
  if (!run) return res.status(404).json(fail("Policy run not found", 404));
  if (run.status !== "staged") return res.status(400).json(fail(`Run is already ${run.status}`));
  if (!clean(req.body?.reason)) return res.status(400).json(fail("A reject reason is required"));
  run("UPDATE bnr_policy_runs SET status='rejected' WHERE id=?", [run.id]);
  audit(req.user, "POLICY_REJECT", "bnr_policy_run", run.id, { reason: clean(req.body.reason) });
  res.json(ok({ run: get("SELECT * FROM bnr_policy_runs WHERE id=?", [run.id]) }));
});

/* ============ B26 — unallocated payments queue (statement lines → receipt) ============ */
function suggestForLine(line) {
  const suggestions = [];
  const narration = String(line.narration || "").toLowerCase();
  const amount = r2(line.amount);
  // exact outstanding match first
  const byAmount = all(`SELECT s.id, s.first_name||' '||COALESCE(s.last_name,'') name, s.admission_no,
      (SELECT COALESCE(SUM(fa.amount),0) - COALESCE((SELECT SUM(amount) FROM bnr_discount_grants dg WHERE dg.holder_type='student' AND dg.holder_id=s.id),0)
         - COALESCE((SELECT SUM(l.amount) FROM bnr_receipt_lines l JOIN bnr_receipts rc ON rc.id=l.receipt_id AND l.revision=rc.revision
         WHERE rc.holder_type='student' AND rc.holder_id=s.id AND rc.status!='cancelled'),0)
       FROM bnr_fee_assignments fa WHERE fa.holder_type='student' AND fa.holder_id=s.id AND fa.status='active') due
    FROM students s WHERE s.status='Active' LIMIT 800`);
  for (const s of byAmount) {
    if (Math.abs(r2(s.due) - amount) < 0.01) suggestions.push({ holder_type: "student", holder_id: s.id, name: s.name, code: s.admission_no, confidence: 0.97, why: `outstanding exactly ${inr(amount)}` });
    else if (narration && s.name.toLowerCase().split(" ").every(w => w.length > 2 && narration.includes(w))) suggestions.push({ holder_type: "student", holder_id: s.id, name: s.name, code: s.admission_no, confidence: 0.85, why: "name words appear in the statement narration" });
    else if (narration.includes(s.admission_no.toLowerCase())) suggestions.push({ holder_type: "student", holder_id: s.id, name: s.name, code: s.admission_no, confidence: 0.95, why: "admission no. in narration" });
  }
  return suggestions.sort((a, b) => b.confidence - a.confidence).slice(0, 5);
}
r.get("/api/bnr/reconciliation/unallocated", requireAuth(FIN), (req, res) => {
  const lines = all(`SELECT l.*, ba.bank_name FROM bnr_statement_lines l
    LEFT JOIN bank_accounts ba ON ba.id=l.bank_account_id
    WHERE l.match_status='unmatched' AND l.direction='credit' ORDER BY l.txn_date DESC LIMIT 50`)
    .map(l => ({ ...l, suggestions: suggestForLine(l) }));
  res.json(ok({ lines, note: "Auto-matched by UTR (W2) already; these are the remaining credits — confirm a match to create exactly one receipt (B26/BT4)." }));
});
r.post("/api/bnr/reconciliation/unallocated/:id(\\d+)/confirm", requireAuth(FIN), (req, res) => {
  const line = get("SELECT * FROM bnr_statement_lines WHERE id=?", [+req.params.id]);
  if (!line) return res.status(404).json(fail("Statement line not found", 404));
  if (line.match_status === "matched") {
    const prior = get("SELECT receipt_no FROM bnr_receipts WHERE idempotency_key=?", [`unalloc:${line.id}`]);
    return res.json(ok({ receipt_no: prior?.receipt_no || line.matched_receipt_no, idempotent_replay: true }));
  }
  const holderType = clean(req.body?.holder_type) || "student", holderId = +req.body?.holder_id;
  const holder = holderInfo(holderType, holderId);
  if (!holder) return res.status(404).json(fail("Holder not found", 404));
  const idemKey = `unalloc:${line.id}`;
  const prior = get("SELECT * FROM bnr_receipts WHERE idempotency_key=?", [idemKey]);
  if (prior) return res.json(ok({ receipt: receiptDetail(prior.id), idempotent_replay: true }));
  const amount = r2(line.amount);
  const { lines, unallocated } = allocateOldestFirst(holderType, holderId, amount);
  if (!lines.length) return res.status(409).json(fail("Nothing is due for this student — the credit cannot be allocated (refund it instead, G05)", 409));
  if (unallocated > 0.01) lines[0].amount = r2(lines[0].amount + unallocated); // excess as advance credit (G04)
  const bankAccountId = line.bank_account_id || SETTLEMENT_BANK();
  const v = { holder, date: String(line.txn_date || "").slice(0, 10) || todayLocal(), lines, payable: amount, lineTotal: amount, payTotal: amount, advance_credit: unallocated,
    discount: { amount: 0, discount_id: null, name: "", remarks: "" },
    payments: [{ mode: "Online Transfer", amount, bank_account_id: bankAccountId, utr: clean(line.reference) || null, online_ref: `STMT-LINE-${line.id}` }],
    reason: "Unallocated statement credit confirmed" };
  const no = nextReceiptNo();
  let rid;
  try { rid = insertReceiptTx({ no, holder: v.holder, date: v.date, payable: amount, discount: v.discount, remarks: `Statement credit ${line.reference || line.id} — confirmed match (B26)`, actor: req.user, idemKey, v }); }
  catch (e) { return res.status(500).json(fail(`Receipt could not be posted: ${e.message}`, 500)); }
  run("UPDATE bnr_statement_lines SET match_status='matched', matched_receipt_no=?, matched_payment_id=NULL WHERE id=?", [no, line.id]);
  audit(req.user, "UNALLOC_CONFIRM", "bnr_statement_line", line.id, { receipt_no: no, holder: `${holderType}:${holderId}`, amount });
  res.json(ok({ receipt: receiptDetail(rid), receipt_no: no, advance_credit: unallocated }));
});

export default r;
