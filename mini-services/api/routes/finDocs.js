// Finance Document Centre — one register for every finance document the school issues,
// and one A4 renderer (letterhead, parties, line table, amount in words, signatures,
// verification code) so every receipt, bill, invoice, voucher, advice, payslip, PO and
// day sheet can be previewed, printed / saved as PDF, or downloaded.
import { Router } from "express";
import { createHash } from "crypto";
import { all, get, ok, fail, requireAuth, int } from "../lib/db.js";
import { schoolMeta, amountInWords } from "./bnrFinance.js";
import { cashBankBalance, cashFlows, monthlyCashflow } from "../lib/cashbook.js";

const r = Router();
const FIN = ["School Admin", "Principal", "Accounts"];
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const inr = (n) => "₹" + (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const fmtDate = (d) => {
  if (!d) return "—";
  const x = new Date(String(d).slice(0, 10) + "T00:00:00");
  return isNaN(x) ? String(d) : x.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

/* ---------------------------------------------------------------- types */
const STUDENT_NAME = "TRIM(s.first_name||' '||COALESCE(s.last_name,''))";
export const DOC_TYPES = [
  { key: "fee_receipt", label: "Fee receipt", group: "Collect money",
    sql: `SELECT 'fee_receipt' type, r.id, r.receipt_no no, r.receipt_date date,
      CASE WHEN r.holder_type='student' THEN ${STUDENT_NAME} ELSE a.student_name END party, r.total amount, r.status
      FROM bnr_receipts r LEFT JOIN students s ON r.holder_type='student' AND s.id=r.holder_id
      LEFT JOIN admissions a ON r.holder_type!='student' AND a.id=r.holder_id` },
  { key: "fee_invoice", label: "Fee invoice / bill", group: "Collect money",
    sql: `SELECT 'fee_invoice' type, i.id, i.invoice_no no, i.issue_date date, ${STUDENT_NAME} party, i.net_amount amount, i.status
      FROM invoices i LEFT JOIN students s ON s.id=i.student_id` },
  { key: "fee_payment", label: "Fee payment receipt (term fees)", group: "Collect money",
    sql: `SELECT 'fee_payment' type, p.id, p.receipt_no no, substr(p.paid_at,1,10) date, ${STUDENT_NAME} party, p.amount, COALESCE(p.status,'Paid') status
      FROM payments p LEFT JOIN students s ON s.id=p.student_id` },
  { key: "donation_receipt", label: "Donation receipt", group: "Collect money",
    sql: `SELECT 'donation_receipt' type, d.id, d.receipt_no no, d.donate_date date,
      CASE WHEN d.anonymous=1 THEN 'Anonymous donor' ELSE pt.display_name END party, d.amount, d.status
      FROM donation_entries d LEFT JOIN parties pt ON pt.id=d.donor_party_id` },
  { key: "refund", label: "Refund voucher", group: "Spend money",
    sql: `SELECT 'refund' type, f.id, f.refund_no no, substr(f.created_at,1,10) date,
      CASE WHEN f.holder_type='student' THEN ${STUDENT_NAME} ELSE a.student_name END party, f.amount, f.status
      FROM bnr_refunds f LEFT JOIN students s ON f.holder_type='student' AND s.id=f.holder_id
      LEFT JOIN admissions a ON f.holder_type!='student' AND a.id=f.holder_id` },
  { key: "expense_voucher", label: "Expense / payment voucher", group: "Spend money",
    sql: `SELECT 'expense_voucher' type, e.id, e.voucher_no no, e.expense_date date, e.party_name party, e.amount, e.status FROM bnr_expenses e` },
  { key: "payout_advice", label: "Payout advice", group: "Spend money",
    sql: `SELECT 'payout_advice' type, e.id, e.advice_no no, substr(COALESCE(e.paid_at,e.requested_at),1,10) date,
      COALESCE(NULLIF(e.payee_name,''), vd.legal_name, vd.name, u.name, e.description) party, e.amount, e.status
      FROM expense_requests e LEFT JOIN vendors vd ON vd.id=e.vendor_id LEFT JOIN users u ON e.payee_type='staff' AND u.id=e.payee_id
      WHERE e.advice_no IS NOT NULL` },
  { key: "purchase_order", label: "Purchase order", group: "Spend money",
    sql: `SELECT 'purchase_order' type, po.id, po.po_no no, substr(po.issued_at,1,10) date, COALESCE(v.legal_name, v.name) party, po.amount, po.status
      FROM purchase_orders po LEFT JOIN vendors v ON v.id=po.vendor_id` },
  { key: "payslip", label: "Payslip", group: "Payroll",
    sql: `SELECT 'payslip' type, ps.id, 'PS/'||pr.period||'/'||COALESCE(u.employee_id, u.id) no, substr(pr.run_at,1,10) date, u.name party, ps.net amount, pr.status
      FROM payslips ps JOIN payroll_runs pr ON pr.id=ps.run_id JOIN users u ON u.id=ps.employee_id` },
  { key: "voucher", label: "Accounting voucher (receipt, payment, journal, contra)", group: "Books & bank",
    sql: `SELECT 'voucher' type, v.id, v.voucher_no no, v.date, COALESCE(pt.display_name, v.kind||' — '||substr(COALESCE(v.narration,''),1,60)) party, v.amount, v.status
      FROM vouchers v LEFT JOIN parties pt ON pt.id=v.party_id` },
  { key: "day_sheet", label: "Day sheet (close & lock)", group: "Books & bank",
    sql: `SELECT 'day_sheet' type, d.id, 'DAY/'||d.close_date no, d.close_date date, COALESCE(d.closed_by,'—') party, d.counted_cash amount, d.status FROM bnr_day_closes d` },
];
const TYPE = Object.fromEntries(DOC_TYPES.map((t) => [t.key, t]));
const safeAll = (sql, p = []) => { try { return all(sql, p); } catch { return []; } };
const safeGet = (sql, p = []) => { try { return get(sql, p); } catch { return null; } };

/* ---------------------------------------------------------------- register */
r.get("/api/finance/docs", requireAuth(FIN), (req, res) => {
  const types = req.query.type && TYPE[req.query.type] ? [TYPE[req.query.type]] : DOC_TYPES;
  const q = String(req.query.q || "").trim().toLowerCase();
  const from = String(req.query.from || ""), to = String(req.query.to || "");
  const limit = Math.min(200, Math.max(10, int(req.query.limit) || 50));
  const page = Math.max(1, int(req.query.page) || 1);
  const where = [], params = [];
  if (q) { where.push("(lower(COALESCE(no,'')) LIKE ? OR lower(COALESCE(party,'')) LIKE ?)"); params.push(`%${q}%`, `%${q}%`); }
  if (from) { where.push("date >= ?"); params.push(from); }
  if (to) { where.push("date <= ?"); params.push(to); }
  const union = types.map((t) => `SELECT * FROM (${t.sql})`).join(" UNION ALL ");
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  let rows = [], total = 0;
  try {
    total = get(`SELECT COUNT(*) c FROM (${union}) ${w}`, params).c;
    rows = all(`SELECT * FROM (${union}) ${w} ORDER BY date DESC, id DESC LIMIT ? OFFSET ?`, [...params, limit, (page - 1) * limit]);
  } catch (e) { return res.status(500).json(fail("Could not read the document register: " + e.message)); }
  const counts = DOC_TYPES.map((t) => ({ key: t.key, label: t.label, group: t.group, count: safeGet(`SELECT COUNT(*) c FROM (${t.sql})`)?.c || 0 }));
  res.json(ok({
    rows: rows.map((x) => ({ ...x, amount: r2(x.amount), type_label: TYPE[x.type]?.label || x.type })),
    total, page, limit, pages: Math.max(1, Math.ceil(total / limit)), counts,
  }));
});

/* ---------------------------------------------------------------- document models */
const verifyCode = (type, id, no, amount) => createHash("sha256").update(`${type}|${id}|${no}|${r2(amount)}`).digest("hex").slice(0, 12).toUpperCase();
const bankLabel = (id) => { const b = id ? safeGet("SELECT bank_name, account_no_masked FROM bank_accounts WHERE id=?", [id]) : null; return b ? `${b.bank_name} ${b.account_no_masked !== "—" ? b.account_no_masked : ""}`.trim() : null; };
function holder(type, id) {
  if (type === "student") {
    const s = safeGet(`SELECT s.*, g.name grade, sec.name section, gu.full_name guardian, gu.phone FROM students s
      LEFT JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id LEFT JOIN guardians gu ON gu.id=s.guardian_id WHERE s.id=?`, [id]);
    if (!s) return [["Student", "—"]];
    return [["Student", `${s.first_name} ${s.last_name || ""}`.trim()], ["Admission no.", s.admission_no], ["Class", `${s.grade || ""}${s.section ? " – " + s.section : ""}` || "—"], ["Parent / guardian", s.guardian || "—"], ["Phone", s.phone || "—"]];
  }
  const a = safeGet("SELECT a.*, g.name grade FROM admissions a LEFT JOIN grades g ON g.id=a.grade_applied_id WHERE a.id=?", [id]);
  if (!a) return [["Applicant", "—"]];
  return [["Applicant", a.student_name], ["Application no.", a.application_no], ["Class applied", a.grade || "—"], ["Parent / guardian", a.guardian_name || "—"], ["Phone", a.guardian_phone || "—"]];
}
const voidish = (s) => /cancel|reversed|void|rejected/i.test(String(s || ""));

const BUILD = {
  fee_receipt(id) {
    const rc = get("SELECT * FROM bnr_receipts WHERE id=?", [id]); if (!rc) return null;
    const lines = all("SELECT l.amount, fh.name head FROM bnr_receipt_lines l LEFT JOIN fee_heads fh ON fh.id=l.fee_head_id WHERE l.receipt_id=? AND l.revision=?", [rc.id, rc.revision]);
    const pays = all("SELECT * FROM bnr_receipt_payments WHERE receipt_id=? AND revision=?", [rc.id, rc.revision]);
    const gross = r2(lines.reduce((a, x) => a + x.amount, 0));
    return {
      title: "Fee Receipt", no: rc.receipt_no + (rc.revision > 1 ? ` (rev ${rc.revision})` : ""), date: rc.receipt_date, status: rc.status,
      left: holder(rc.holder_type, rc.holder_id),
      right: [["Receipt no.", rc.receipt_no], ["Date", fmtDate(rc.receipt_date)], ["Collected by", rc.collected_by_name || "—"], ["Series", rc.series || "Regular"]],
      table: { cols: ["#", "Fee head", "Amount"], align: ["c", "l", "r"], rows: lines.map((l, i) => [i + 1, l.head || "Fee", inr(l.amount)]),
        foot: [...(rc.discount_amount ? [["", "Discount / concession", "– " + inr(rc.discount_amount)]] : []), ["", "Total received", inr(rc.total)]] },
      extra: pays.length ? { title: "Payment details", cols: ["Mode", "Reference", "Amount"], align: ["l", "l", "r"],
        rows: pays.map((p) => [p.mode, [p.utr && `UTR ${p.utr}`, p.cheque_no && `Chq ${p.cheque_no} ${p.cheque_bank || ""} ${p.cheque_date ? fmtDate(p.cheque_date) : ""}`, p.online_ref, bankLabel(p.bank_account_id), p.voucher_no && `Voucher ${p.voucher_no}`].filter(Boolean).join(" · ") || "—", inr(p.amount)]) } : null,
      amount: rc.total, gross, notes: rc.remarks, verify: rc.verify_token?.slice(0, 12).toUpperCase(),
      sign: ["Parent / payer", "Cashier", "Accounts officer"],
      footer: "This is a computer-generated receipt. Fees once paid are refundable only as per the school's refund policy.",
    };
  },
  fee_invoice(id) {
    const i = get("SELECT * FROM invoices WHERE id=?", [id]); if (!i) return null;
    const lines = safeAll("SELECT label, kind, amount FROM invoice_lines WHERE invoice_id=?", [id]);
    const heads = lines.length ? lines.map((l) => [l.label + (l.kind && l.kind !== "fee" ? ` (${l.kind})` : ""), l.amount])
      : safeAll(`SELECT fh.name, fsh.amount FROM fee_structure_heads fsh JOIN fee_heads fh ON fh.id=fsh.head_id WHERE fsh.structure_id=?`, [i.structure_id]).map((x) => [x.name, x.amount]);
    const pays = all("SELECT receipt_no, paid_at, mode, amount FROM payments WHERE invoice_id=? ORDER BY paid_at", [id]);
    const rows = heads.length ? heads.map((h, k) => [k + 1, h[0], inr(h[1])]) : [[1, `${i.term || "Term"} fees`, inr(i.base_amount || i.net_amount)]];
    return {
      title: i.status === "Paid" ? "Fee Invoice (Paid)" : "Fee Invoice / Bill", no: i.invoice_no, date: i.issue_date, status: i.status,
      left: holder("student", i.student_id),
      right: [["Invoice no.", i.invoice_no], ["Issue date", fmtDate(i.issue_date)], ["Due date", fmtDate(i.due_date)], ["Term", i.term || "—"]],
      table: { cols: ["#", "Particulars", "Amount"], align: ["c", "l", "r"], rows,
        foot: [["", "Net amount", inr(i.net_amount)], ["", "Paid so far", inr(i.paid_amount)], ["", "Balance due", inr(i.balance)]] },
      extra: pays.length ? { title: "Payments received", cols: ["Receipt", "Date", "Mode", "Amount"], align: ["l", "l", "l", "r"], rows: pays.map((p) => [p.receipt_no, fmtDate(p.paid_at), p.mode, inr(p.amount)]) } : null,
      amount: i.balance > 0 ? i.balance : i.net_amount, amountLabel: i.balance > 0 ? "Balance due" : "Invoice amount",
      notes: i.notes || (i.balance > 0 ? `Please pay the balance of ${inr(i.balance)} on or before ${fmtDate(i.due_date)}.` : null),
      sign: ["Accounts officer", "Principal"],
      footer: "Payable at the school fee counter, by UPI / online transfer, or by cheque in favour of the school.",
    };
  },
  fee_payment(id) {
    const p = get("SELECT p.*, i.invoice_no, i.term, i.balance FROM payments p LEFT JOIN invoices i ON i.id=p.invoice_id WHERE p.id=?", [id]); if (!p) return null;
    return {
      title: "Fee Payment Receipt", no: p.receipt_no, date: p.paid_at, status: p.status || "Paid",
      left: holder("student", p.student_id),
      right: [["Receipt no.", p.receipt_no], ["Date", fmtDate(p.paid_at)], ["Against invoice", p.invoice_no || "—"], ["Mode", p.mode || "—"]],
      table: { cols: ["#", "Particulars", "Amount"], align: ["c", "l", "r"], rows: [[1, `${p.term || "Term"} fees — invoice ${p.invoice_no || ""}`, inr(p.amount)]], foot: [["", "Amount received", inr(p.amount)]] },
      amount: p.amount, notes: [p.reference && `Reference: ${p.reference}`, p.gateway_txn_id && `Gateway txn: ${p.gateway_txn_id}`, p.cancelled_reason && `Cancelled: ${p.cancelled_reason}`, p.balance != null && `Balance on invoice after this payment: ${inr(p.balance)}`].filter(Boolean).join(" · "),
      sign: ["Parent / payer", "Cashier"],
    };
  },
  donation_receipt(id) {
    const d = get(`SELECT d.*, pt.display_name donor, pt.pan, pt.address, pt.mobile FROM donation_entries d LEFT JOIN parties pt ON pt.id=d.donor_party_id WHERE d.id=?`, [id]); if (!d) return null;
    return {
      title: "Donation Receipt", no: d.receipt_no, date: d.donate_date, status: d.status,
      left: d.anonymous ? [["Donor", "Anonymous donor"]] : [["Donor", d.donor || "—"], ["PAN", d.pan || "—"], ["Address", d.address || "—"], ["Phone", d.mobile || "—"]],
      right: [["Receipt no.", d.receipt_no], ["Date", fmtDate(d.donate_date)], ["Mode", d.mode], ["Ledger voucher", d.voucher_no || "—"]],
      table: { cols: ["#", "Purpose", "Amount"], align: ["c", "l", "r"], rows: [[1, d.purpose || "General donation", inr(d.amount)]], foot: [["", "Total donation", inr(d.amount)]] },
      amount: d.amount, verify: d.verify_token?.slice(0, 12).toUpperCase(), sign: ["Accounts officer", "Principal / Trustee"],
      footer: "Thank you for supporting the school.",
    };
  },
  refund(id) {
    const f = get("SELECT f.*, fh.name head FROM bnr_refunds f LEFT JOIN fee_heads fh ON fh.id=f.fee_head_id WHERE f.id=?", [id]); if (!f) return null;
    return {
      title: "Fee Refund Voucher", no: f.refund_no, date: f.created_at, status: f.status,
      left: holder(f.holder_type, f.holder_id),
      right: [["Refund no.", f.refund_no], ["Date", fmtDate(f.created_at)], ["Mode", f.mode], ["Paid from", bankLabel(f.bank_account_id) || (f.mode === "Cash" ? "Cash in hand" : "—")], ["Ledger voucher", f.voucher_no || "—"]],
      table: { cols: ["#", "Fee head refunded", "Reason", "Amount"], align: ["c", "l", "l", "r"], rows: [[1, f.head || "—", f.reason || "—", inr(f.amount)]], foot: [["", "", "Total refunded", inr(f.amount)]] },
      amount: f.amount, notes: f.reference_no ? `Reference: ${f.reference_no}` : null, sign: ["Received by (parent)", "Prepared by", "Approved by"],
    };
  },
  expense_voucher(id) {
    const e = get(`SELECT e.*, c.name head, COALESCE(v.legal_name, v.name) vendor, v.gstin, v.pan FROM bnr_expenses e LEFT JOIN chart_of_accounts c ON c.id=e.head_id
      LEFT JOIN vendors v ON v.id=e.vendor_id WHERE e.id=?`, [id]); if (!e) return null;
    return {
      title: "Payment Voucher", no: e.voucher_no + (e.revision > 1 ? ` (rev ${e.revision})` : ""), date: e.expense_date, status: e.status,
      left: [["Paid to", e.party_name], ["Vendor", e.vendor || "—"], ["GSTIN", e.gstin || "—"], ["PAN", e.pan || "—"]],
      right: [["Voucher no.", e.voucher_no], ["Date", fmtDate(e.expense_date)], ["Mode", e.mode], ["Paid from", bankLabel(e.bank_account_id) || (e.mode === "Cash" ? "Cash in hand" : "—")], ["Reference", e.reference_no || "—"], ["Ledger voucher", e.posted_voucher_no || "—"]],
      table: { cols: ["#", "Expense head", "Narration", "Amount"], align: ["c", "l", "l", "r"], rows: [[1, e.head || "—", e.narration || "—", inr(e.amount)]], foot: [["", "", "Total paid", inr(e.amount)]] },
      amount: e.amount, notes: e.approved_by_text ? `Approved by ${e.approved_by_text}` : null,
      sign: ["Receiver's signature", "Prepared by", "Approved by"],
    };
  },
  payout_advice(id) {
    const e = get(`SELECT e.*, COALESCE(vd.legal_name, vd.name) vendor, vd.bank_name vbank, vd.bank_account vacc, u.name staff FROM expense_requests e LEFT JOIN vendors vd ON vd.id=e.vendor_id
      LEFT JOIN users u ON e.payee_type='staff' AND u.id=e.payee_id WHERE e.id=?`, [id]); if (!e) return null;
    const payee = e.payee_name || e.vendor || e.staff || e.description || "—";
    return {
      title: "Payout Advice", no: e.advice_no, date: e.paid_at || e.requested_at, status: e.status,
      left: [["Payee", payee], ["Payee type", e.payee_type || "—"], ["Bank", e.vbank || "—"], ["Account", e.vacc || "—"]],
      right: [["Advice no.", e.advice_no], ["Request", e.request_code], ["Requested", `${fmtDate(e.requested_at)} by ${e.requested_by || "—"}`], ["Paid on", fmtDate(e.paid_at)], ["Mode", e.payment_mode || "—"], ["Reference", e.payment_ref || e.pay_reference || "—"]],
      table: { cols: ["#", "Category", "Cost centre", "Purpose", "Amount"], align: ["c", "l", "l", "l", "r"],
        rows: [[1, e.category || "—", e.cost_center || "—", e.description || "—", inr(e.amount)]], foot: [["", "", "", "Amount paid", inr(e.amount)]] },
      amount: e.amount, notes: [e.payout_type && `Payout type: ${e.payout_type}`, e.decision_note, e.receipt_due && `Bills / receipts due by ${fmtDate(e.receipt_due)}`].filter(Boolean).join(" · "),
      sign: ["Payee", "Requested by", "Approved by"],
    };
  },
  purchase_order(id) {
    const po = get(`SELECT po.*, COALESCE(v.legal_name, v.name) vendor, v.address, v.gstin, v.phone, v.email, v.payment_terms FROM purchase_orders po LEFT JOIN vendors v ON v.id=po.vendor_id WHERE po.id=?`, [id]); if (!po) return null;
    const items = J(po.items_json, []);
    return {
      title: "Purchase Order", no: po.po_no, date: po.issued_at, status: po.status,
      left: [["Vendor", po.vendor || "—"], ["Address", po.address || "—"], ["GSTIN", po.gstin || "—"], ["Contact", [po.phone, po.email].filter(Boolean).join(" · ") || "—"]],
      right: [["PO no.", po.po_no], ["Date", fmtDate(po.issued_at)], ["Issued by", po.issued_by || "—"], ["Payment terms", po.payment_terms || "As agreed"]],
      table: { cols: ["#", "Item", "Qty", "Rate", "Amount"], align: ["c", "l", "r", "r", "r"],
        rows: items.map((it, k) => [k + 1, it.item || it.name || "Item", it.qty ?? 1, inr(it.rate ?? it.price), inr((it.qty ?? 1) * (it.rate ?? it.price ?? 0))]),
        foot: [["", "", "", "PO total", inr(po.amount)]] },
      amount: po.amount, notes: "Please quote the PO number on your invoice and delivery challan.", sign: ["Prepared by", "Approved by", "Vendor acceptance"],
    };
  },
  payslip(id) {
    const ps = get(`SELECT ps.*, pr.period, pr.status run_status, u.name, u.employee_id code, u.role, ep.pan, ep.uan, ep.bank_name, ep.bank_account, d.name dept
      FROM payslips ps JOIN payroll_runs pr ON pr.id=ps.run_id JOIN users u ON u.id=ps.employee_id
      LEFT JOIN employee_profiles ep ON ep.user_id=u.id LEFT JOIN departments d ON d.id=ep.department_id WHERE ps.id=?`, [id]); if (!ps) return null;
    const c = J(ps.components_json, {}) || {};
    const earn = c.earnings?.length ? c.earnings : [{ label: "Gross salary", amount: ps.gross }];
    const ded = c.deductions?.length ? c.deductions : (ps.deductions ? [{ label: "Total deductions", amount: ps.deductions }] : []);
    const reimb = c.reimbursements || [];
    const n = Math.max(earn.length, ded.length);
    const rows = Array.from({ length: n }, (_, k) => [earn[k]?.label || "", earn[k] ? inr(earn[k].amount) : "", ded[k]?.label || "", ded[k] ? inr(ded[k].amount) : ""]);
    const [y, m] = String(ps.period).split("-");
    const monthName = new Date(Number(y), Number(m) - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
    return {
      title: `Payslip — ${monthName}`, no: `PS/${ps.period}/${ps.code || ps.employee_id}`, date: `${ps.period}-28`, status: ps.run_status,
      left: [["Employee", ps.name], ["Employee ID", ps.code || "—"], ["Designation", ps.role || "—"], ["Department", ps.dept || c.department || "—"]],
      right: [["Pay period", monthName], ["Paid days", ps.days_paid ? ps.days_paid : (ps.lop_days ? 0 : "Full month")], ["Loss-of-pay days", ps.lop_days ?? 0], ["PAN", ps.pan || "—"], ["UAN", ps.uan || "—"], ["Bank", [ps.bank_name || c.bank_name, ps.bank_account || c.bank_account].filter((x) => x && x !== "—").join(" ") || "—"]],
      table: { cols: ["Earnings", "Amount", "Deductions", "Amount"], align: ["l", "r", "l", "r"], rows,
        foot: [["Gross earnings", inr(ps.gross), "Total deductions", inr(c.deductions?.length ? c.deductions.reduce((a, x) => a + x.amount, 0) : ps.deductions)]] },
      extra: reimb.length ? { title: "Reimbursements (added to pay)", cols: ["Claim", "Amount"], align: ["l", "r"], rows: reimb.map((x) => [x.label || x.category || x.title || "Reimbursement", inr(x.amount ?? x.approved)]) } : null,
      amount: ps.net, amountLabel: "Net pay", sign: ["Employee", "HR / Accounts", "Principal"],
      footer: "This is a system-generated payslip and does not require a physical signature.",
    };
  },
  voucher(id) {
    const v = get("SELECT v.*, pt.display_name party FROM vouchers v LEFT JOIN parties pt ON pt.id=v.party_id WHERE v.id=?", [id]); if (!v) return null;
    const lines = all(`SELECT vl.*, c.code, c.name account FROM voucher_lines vl JOIN chart_of_accounts c ON c.id=vl.account_id WHERE vl.voucher_id=? ORDER BY vl.debit DESC, vl.id`, [id]);
    const dr = r2(lines.reduce((a, x) => a + x.debit, 0)), cr = r2(lines.reduce((a, x) => a + x.credit, 0));
    const rev = v.reversal_of ? safeGet("SELECT voucher_no FROM vouchers WHERE id=?", [v.reversal_of])?.voucher_no : null;
    const titles = { Receipt: "Receipt Voucher", Payment: "Payment Voucher", Journal: "Journal Voucher", Contra: "Contra Voucher (Fund Transfer)" };
    return {
      title: titles[v.kind] || `${v.kind} Voucher`, no: v.voucher_no, date: v.date, status: v.status,
      left: [["Party", v.party || "—"], ["Mode", v.mode || "—"], ["Bank reference", v.bank_ref || "—"], ["Source", v.source_module || "Manual"]],
      right: [["Voucher no.", v.voucher_no], ["Date", fmtDate(v.date)], ["Prepared by", v.prepared_by || v.created_by || "—"], ["Approved by", v.approved_by || "—"], ["Posted by", v.posted_by || "—"], ...(rev ? [["Reverses", rev]] : [])],
      table: { cols: ["Code", "Account", "Memo", "Debit", "Credit"], align: ["l", "l", "l", "r", "r"],
        rows: lines.map((l) => [l.code, l.account, l.memo || "", l.debit ? inr(l.debit) : "", l.credit ? inr(l.credit) : ""]),
        foot: [["", "", "Total", inr(dr), inr(cr)]] },
      amount: v.amount, notes: v.narration ? `Narration: ${v.narration}` : null, verify: v.verify_token?.slice(0, 12).toUpperCase(),
      sign: ["Prepared by", "Checked by", "Authorised signatory"],
    };
  },
  day_sheet(id) {
    const d = get("SELECT * FROM bnr_day_closes WHERE id=?", [id]); if (!d) return null;
    const den = J(d.denominations_json, {});
    const denRows = Object.entries(den).map(([k, n]) => k === "coins" ? ["Coins (total)", "", inr(n)] : [`₹${k} notes`, n, inr(Number(k) * Number(n))]);
    const cashIds = all("SELECT id FROM chart_of_accounts WHERE is_cash=1 OR is_bank=1 OR code='1050'").map((x) => x.id).join(",") || "-1";
    const flows = all(`SELECT v.voucher_no, v.kind, v.narration, c.name account, vl.debit, vl.credit FROM voucher_lines vl JOIN vouchers v ON v.id=vl.voucher_id
      JOIN chart_of_accounts c ON c.id=vl.account_id WHERE vl.account_id IN (${cashIds}) AND v.date=? AND v.status IN ('posted','reversed') ORDER BY v.id`, [d.close_date]);
    const tin = r2(flows.reduce((a, x) => a + x.debit, 0)), tout = r2(flows.reduce((a, x) => a + x.credit, 0));
    return {
      title: "Day Sheet — Close & Lock", no: `DAY/${d.close_date}`, date: d.close_date, status: d.status,
      left: [["Business date", fmtDate(d.close_date)], ["Closed by", d.closed_by || "—"], ["Closed at", d.closed_at || "—"], ...(d.reopened_by ? [["Reopened by", `${d.reopened_by} — ${d.reopen_reason || ""}`]] : [])],
      right: [["System cash", inr(d.system_cash)], ["Counted cash", inr(d.counted_cash)], ["Variance", inr(d.variance)], ["Variance reason", d.variance_reason || "—"]],
      table: { cols: ["Voucher", "Type", "Account", "Narration", "In", "Out"], align: ["l", "l", "l", "l", "r", "r"],
        rows: flows.map((f) => [f.voucher_no, f.kind, f.account, (f.narration || "").slice(0, 70), f.debit ? inr(f.debit) : "", f.credit ? inr(f.credit) : ""]),
        foot: [["", "", "", "Day total", inr(tin), inr(tout)]] },
      extra: denRows.length ? { title: "Cash count (denominations)", cols: ["Denomination", "Count", "Value"], align: ["l", "r", "r"], rows: denRows } : null,
      amount: d.counted_cash, amountLabel: "Cash counted", sign: ["Cashier", "Accounts officer", "Principal"],
    };
  },
};

/* ---------------------------------------------------------------- renderer */
export function renderDocHtml(doc, { type, id }) {
  const s = schoolMeta();
  const code = doc.verify || verifyCode(type, id, doc.no, doc.amount);
  const kv = (rows) => rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v ?? "—")}</td></tr>`).join("");
  const tbl = (t) => t ? `<table class="lines"><thead><tr>${t.cols.map((c, i) => `<th class="${t.align?.[i] || "l"}">${esc(c)}</th>`).join("")}</tr></thead>
    <tbody>${t.rows.length ? t.rows.map((row) => `<tr>${row.map((c, i) => `<td class="${t.align?.[i] || "l"}">${esc(c)}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${t.cols.length}" class="c muted">No entries</td></tr>`}</tbody>
    ${t.foot ? `<tfoot>${t.foot.map((row) => `<tr>${row.map((c, i) => `<td class="${t.align?.[i] || "l"}">${esc(c)}</td>`).join("")}</tr>`).join("")}</tfoot>` : ""}</table>` : "";
  const isVoid = voidish(doc.status);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(doc.title)} ${esc(doc.no)}</title>
<style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", Inter, Arial, sans-serif; color: #1f2a44; font-size: 12px; background: #fff; }
  .page { width: 186mm; min-height: 270mm; margin: 0 auto; padding: 4mm 0; position: relative; display: flex; flex-direction: column; }
  .lh { display: flex; align-items: center; gap: 14px; border-bottom: 3px solid #1e3a8a; padding-bottom: 10px; }
  .logo { width: 54px; height: 54px; border-radius: 12px; background: #1e3a8a; color: #fff; display: grid; place-items: center; font-weight: 800; font-size: 18px; letter-spacing: .5px; }
  .lh h1 { margin: 0; font-size: 20px; color: #1e3a8a; letter-spacing: .2px; }
  .lh .sub { color: #5b6b8c; font-size: 10.5px; line-height: 1.5; }
  .title { display: flex; justify-content: space-between; align-items: flex-end; margin: 14px 0 10px; }
  .title h2 { margin: 0; font-size: 17px; text-transform: uppercase; letter-spacing: 1.2px; }
  .title .no { text-align: right; font-size: 11px; color: #5b6b8c; }
  .title .no b { display: block; font-size: 14px; color: #1f2a44; }
  .chip { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .5px; background: #e8f5ee; color: #12724a; margin-top: 4px; }
  .chip.void { background: #fde8e8; color: #b42318; }
  .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px; }
  .box { border: 1px solid #dfe5f0; border-radius: 8px; padding: 8px 10px; }
  .box table { width: 100%; border-collapse: collapse; }
  .box th { text-align: left; font-weight: 600; color: #5b6b8c; width: 38%; padding: 2.5px 0; vertical-align: top; font-size: 11px; }
  .box td { padding: 2.5px 0; font-weight: 600; }
  table.lines { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
  table.lines th { background: #eef2fa; color: #1e3a8a; font-size: 10.5px; text-transform: uppercase; letter-spacing: .4px; padding: 7px 8px; border-bottom: 1px solid #c9d3e6; }
  table.lines td { padding: 6px 8px; border-bottom: 1px solid #eef1f6; vertical-align: top; }
  table.lines tfoot td { font-weight: 700; border-bottom: none; border-top: 1px solid #c9d3e6; background: #fafbfd; }
  .l { text-align: left; } .r { text-align: right; white-space: nowrap; } .c { text-align: center; } .muted { color: #8a96b0; }
  h3 { font-size: 11px; text-transform: uppercase; letter-spacing: .8px; color: #5b6b8c; margin: 6px 0 6px; }
  .amount { display: flex; justify-content: space-between; align-items: center; background: #1e3a8a; color: #fff; border-radius: 8px; padding: 10px 14px; margin: 6px 0 8px; }
  .amount .k { font-size: 10.5px; text-transform: uppercase; letter-spacing: 1px; opacity: .85; }
  .amount .v { font-size: 20px; font-weight: 800; }
  .words { font-style: italic; color: #33415c; margin-bottom: 8px; }
  .notes { background: #fff8e6; border: 1px solid #f3e1a8; border-radius: 6px; padding: 7px 10px; margin-bottom: 8px; font-size: 11px; }
  .sigs { display: flex; gap: 20px; margin-top: auto; padding-top: 42px; }
  .sigs div { flex: 1; text-align: center; border-top: 1px solid #8a96b0; padding-top: 5px; font-size: 10.5px; color: #5b6b8c; }
  .foot { display: flex; justify-content: space-between; border-top: 1px dashed #c9d3e6; margin-top: 14px; padding-top: 6px; font-size: 9.5px; color: #8a96b0; }
  .wm { position: absolute; top: 40%; left: 0; right: 0; text-align: center; font-size: 90px; font-weight: 900; color: rgba(180,35,24,.10); transform: rotate(-24deg); pointer-events: none; letter-spacing: 6px; }
</style></head><body><div class="page">
  ${isVoid ? `<div class="wm">${esc(String(doc.status).toUpperCase())}</div>` : ""}
  <div class="lh"><div class="logo">${esc(s.code)}</div><div><h1>${esc(s.name)}</h1>
    <div class="sub">${esc(s.address)}<br>${esc(s.phone)} · ${esc(s.email)} · ${esc(s.affiliation)}</div></div></div>
  <div class="title"><div><h2>${esc(doc.title)}</h2><span class="chip ${isVoid ? "void" : ""}">${esc(doc.status || "—")}</span></div>
    <div class="no">No.<b>${esc(doc.no)}</b>${fmtDate(doc.date)} · Session ${esc(s.session)}</div></div>
  <div class="parties"><div class="box"><table>${kv(doc.left || [])}</table></div><div class="box"><table>${kv(doc.right || [])}</table></div></div>
  ${tbl(doc.table)}
  ${doc.extra ? `<h3>${esc(doc.extra.title)}</h3>${tbl(doc.extra)}` : ""}
  <div class="amount"><span class="k">${esc(doc.amountLabel || "Amount")}</span><span class="v">${esc(inr(doc.amount))}</span></div>
  <div class="words">${esc(amountInWords(doc.amount))}</div>
  ${doc.notes ? `<div class="notes">${esc(doc.notes)}</div>` : ""}
  <div class="sigs">${(doc.sign || []).map((x) => `<div>${esc(x)}</div>`).join("")}</div>
  <div class="foot"><span>${esc(doc.footer || "Computer-generated document.")}</span><span>Verification code: <b>${esc(code)}</b> · Printed ${esc(new Date().toLocaleString("en-IN"))}</span></div>
</div></body></html>`;
}

export function buildDoc(type, id) {
  const fn = BUILD[type];
  if (!fn) return null;
  const doc = fn(int(id));
  return doc ? { doc, html: renderDocHtml(doc, { type, id: int(id) }) } : null;
}

/** Resolve a document by its printed number (ledger rows and day sheets carry numbers, not ids).
 *  type "auto" searches every type; voucher numbers prefer the source document (receipt, expense…). */
export function resolveDoc(type, no) {
  const order = type === "auto" ? [...DOC_TYPES.filter((t) => t.key !== "voucher"), TYPE.voucher] : [TYPE[type]].filter(Boolean);
  for (const t of order) {
    const hit = safeGet(`SELECT type, id FROM (${t.sql}) WHERE no=? ORDER BY id DESC LIMIT 1`, [no]);
    if (hit) return hit;
  }
  return null;
}

// GET /api/finance/docs/:type/:id/html  ·  by number: /api/finance/docs/auto/0/html?no=BNR/2026-27/000100
r.get("/api/finance/docs/:type/:id/html", requireAuth(FIN), (req, res) => {
  let { type, id } = req.params;
  const no = String(req.query.no || "").trim();
  if (no) {
    const hit = resolveDoc(type, no);
    if (!hit) return res.status(404).json(fail(`No printable document found for ${no}`, 404));
    ({ type, id } = hit);
  }
  if (!BUILD[type]) return res.status(404).json(fail("Unknown document type", 404));
  let out;
  try { out = buildDoc(type, id); } catch (e) { return res.status(500).json(fail("Could not render the document: " + e.message)); }
  if (!out) return res.status(404).json(fail("Document not found", 404));
  if (req.query.format === "json") return res.json(ok({ title: out.doc.title, no: out.doc.no, status: out.doc.status, amount: r2(out.doc.amount), html: out.html }));
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  if (req.query.download) res.setHeader("Content-Disposition", `attachment; filename="${String(out.doc.no).replace(/[^\w.-]+/g, "_")}.html"`);
  res.send(out.html);
});

/* ---------------------------------------------------------------- finance home */
// One call for the Finance landing page: the figures a bursar checks first thing every day.
r.get("/api/finance/home", requireAuth(FIN), (req, res) => {
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const monthStart = today.slice(0, 8) + "01";
  const t = cashFlows(today, today), m = cashFlows(monthStart, today);
  const n = (sql, p = []) => safeGet(sql, p)?.c || 0;
  const v = (sql, p = []) => r2(safeGet(sql, p)?.v || 0);
  const approvals = {
    payouts: n("SELECT COUNT(*) c FROM expense_requests WHERE status IN ('Submitted','Pending Approval','PENDING_APPROVAL')"),
    concessions: n("SELECT COUNT(*) c FROM concessions WHERE status='Proposed'"),
    refunds: n("SELECT COUNT(*) c FROM fee_refunds WHERE status='Requested'"),
    payroll: n("SELECT COUNT(*) c FROM payroll_runs WHERE status IN ('Submitted','Pending Approval')"),
  };
  const dayClose = safeGet("SELECT status, closed_by, closed_at FROM bnr_day_closes WHERE close_date=? ORDER BY id DESC LIMIT 1", [today]);
  const lastClose = safeGet("SELECT close_date FROM bnr_day_closes WHERE status='closed' ORDER BY close_date DESC LIMIT 1");
  const union = DOC_TYPES.filter((x) => !["fee_payment", "fee_invoice", "payslip", "voucher"].includes(x.key)).map((x) => `SELECT * FROM (${x.sql})`).join(" UNION ALL ");
  res.json(ok({
    today, month_start: monthStart,
    kpis: {
      cash_bank: cashBankBalance(),
      today_in: t.moneyIn, today_out: t.moneyOut,
      month_in: m.moneyIn, month_out: m.moneyOut,
      approvals_total: Object.values(approvals).reduce((a, x) => a + x, 0), approvals,
      overdue_count: n("SELECT COUNT(*) c FROM invoices WHERE status='Overdue'"),
      overdue_amount: v("SELECT COALESCE(SUM(balance),0) v FROM invoices WHERE status='Overdue'"),
      receipts_today: n("SELECT COUNT(*) c FROM bnr_receipts WHERE receipt_date=? AND status!='cancelled'", [today]),
      unreconciled_bank: n("SELECT COUNT(*) c FROM bnr_statement_lines WHERE match_status='unmatched'"),
      receipts_awaited: n("SELECT COUNT(*) c FROM expense_requests WHERE status='RECEIPT_AWAITED'"),
    },
    day: { status: dayClose?.status || "open", closed_by: dayClose?.closed_by || null, closed_at: dayClose?.closed_at || null, last_closed: lastClose?.close_date || null },
    month_map: { in: m.mapIn, out: m.mapOut },
    cashflow: monthlyCashflow(6),
    recent: safeAll(`SELECT * FROM (${union}) ORDER BY date DESC, id DESC LIMIT 8`).map((x) => ({ ...x, amount: r2(x.amount), type_label: TYPE[x.type]?.label })),
  }));
});

export default r;
