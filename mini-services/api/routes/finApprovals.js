// Finance Approvals — one inbox for everything waiting on a finance decision:
// payout requests, fee adjustments, concessions, fee refunds, reimbursement claims
// and payroll runs. Each item carries the module's own decision endpoint, so the
// module's rules (approver roles, limits, mandatory reasons, audit) still apply.
import { Router } from "express";
import { all, ok, requireAuth } from "../lib/db.js";

const r = Router();
const FIN = ["School Admin", "Principal", "Accounts", "HOD", "Registrar"];
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const safe = (sql, p = []) => { try { return all(sql, p); } catch { return []; } };
const STUDENT = "TRIM(st.first_name||' '||COALESCE(st.last_name,''))";
const ageDays = (at) => { const t = Date.parse(String(at || "").replace(" ", "T")); return isNaN(t) ? null : Math.max(0, Math.floor((Date.now() - t) / 86400000)); };

export function financeApprovals() {
  const items = [];
  for (const e of safe(`SELECT e.*, COALESCE(NULLIF(e.payee_name,''), vd.legal_name, vd.name, u.name, e.description) payee
      FROM expense_requests e LEFT JOIN vendors vd ON vd.id=e.vendor_id LEFT JOIN users u ON e.payee_type='staff' AND u.id=e.payee_id
      WHERE e.status IN ('Submitted','Pending Approval','PENDING_APPROVAL') ORDER BY e.requested_at`))
    items.push({ kind: "payout", group: "Spend", id: e.id, ref: e.request_code, title: `${e.category || "Payout"} — ${e.cost_center || ""}`.replace(/ — $/, ""),
      party: e.payee, amount: r2(e.amount), by: e.requested_by, at: e.requested_at, reason: e.description,
      decide: { url: `/api/finance/v2/expense-requests/${e.id}/decision`, reject: true, roles: ["School Admin", "Principal", "HOD", "Registrar"] },
      open: { view: "payout" } });
  for (const p of safe(`SELECT fp.*, ${STUDENT} student, st.admission_no FROM fee_proposals fp JOIN students st ON st.id=fp.student_id WHERE fp.status='Pending' ORDER BY fp.id`))
    items.push({ kind: "fee_proposal", group: "Fees", id: p.id, ref: p.proposal_no, title: `Fee ${String(p.kind || "adjustment").toLowerCase()}`,
      party: `${p.student} (${p.admission_no})`, amount: r2(p.amount), by: p.created_by, at: p.created_at, reason: p.reason,
      decide: { url: `/api/finance/fee/proposals/${p.id}/decision`, reject: true, roles: ["School Admin", "Principal"] },
      open: { view: "fee", params: { tab: "inbox" } } });
  for (const c of safe(`SELECT c.*, ${STUDENT} student, st.admission_no FROM concessions c JOIN students st ON st.id=c.student_id WHERE c.status='Proposed' ORDER BY c.id`))
    items.push({ kind: "concession", group: "Fees", id: c.id, ref: c.code, title: `${c.kind || "Fee"} concession (${c.basis === "percent" ? c.value + "%" : "₹" + c.value})`,
      party: `${c.student} (${c.admission_no})`, amount: c.basis === "percent" ? null : r2(c.value), by: c.proposed_by, at: c.created_at, reason: c.evidence || c.scope,
      decide: { url: `/api/finance/v2/concessions/${c.id}/decision`, reject: true, roles: ["School Admin", "Principal"] },
      open: { view: "fee", params: { tab: "concessions" } } });
  for (const f of safe(`SELECT f.*, ${STUDENT} student, st.admission_no FROM fee_refunds f JOIN students st ON st.id=f.student_id WHERE f.status='Requested' ORDER BY f.id`))
    items.push({ kind: "fee_refund", group: "Fees", id: f.id, ref: f.refund_no, title: `Fee refund${f.mode ? " · " + f.mode : ""}`,
      party: `${f.student} (${f.admission_no})`, amount: r2(f.amount), by: f.requested_by, at: f.created_at, reason: f.reason,
      decide: { url: `/api/finance/v2/fee-refunds/${f.id}/decision`, reject: true, roles: ["School Admin", "Principal"] },
      open: { view: "fee", params: { tab: "refunds" } } });
  for (const x of safe(`SELECT * FROM reimbursements WHERE status IN ('Claimed','Filed','Requested','Under review') ORDER BY id`))
    items.push({ kind: "reimbursement", group: "Spend", id: x.id, ref: x.code || x.claim_no, title: `${x.category || "Reimbursement"} claim`,
      party: x.claimant || x.counterparty, amount: r2(x.claimed), by: x.created_by, at: x.created_at, reason: x.notes,
      decide: { url: `/api/finance/v2/reimbursements/${x.id}/decision`, reject: false, approveBody: { approved: r2(x.claimed) }, roles: ["School Admin", "Principal", "Accounts"] },
      open: { view: "payout" } });
  for (const p of safe(`SELECT * FROM payroll_runs WHERE status='Pending Approval' ORDER BY period`))
    items.push({ kind: "payroll", group: "Payroll", id: p.id, ref: `Payroll ${p.period}`, title: `Payroll run — ${p.employees} employees`,
      party: "All staff", amount: r2(p.net), by: null, at: p.run_at, reason: `Gross ₹${Number(p.gross).toLocaleString("en-IN")} · deductions ₹${Number(p.deductions).toLocaleString("en-IN")}`,
      decide: { url: `/api/finance/payroll/runs/${p.id}/approve`, reject: false, roles: ["School Admin", "Principal"] },
      open: { view: "payroll" } });
  for (const it of items) it.age_days = ageDays(it.at);
  return items;
}

r.get("/api/finance/approvals", requireAuth(FIN), (req, res) => {
  const items = financeApprovals();
  const counts = {};
  for (const it of items) counts[it.kind] = (counts[it.kind] || 0) + 1;
  if (req.query.count) return res.json(ok({ total: items.length, counts }));
  res.json(ok({
    total: items.length, counts, amount: r2(items.reduce((a, x) => a + (x.amount || 0), 0)),
    items: items.map((it) => ({ ...it, can_decide: it.decide.roles.includes(req.user.role) })),
  }));
});

export default r;
