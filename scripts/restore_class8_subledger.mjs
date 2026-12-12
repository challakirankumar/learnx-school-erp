#!/usr/bin/env bun
// restore_class8_subledger.mjs — re-seed the Class 8 (Grade 8) MANUAL fee-assignment sub-ledger
// so the two ledgers agree (K23d invariant, Task 78): every Grade 8 student with an overdue
// INVOICE balance gets an active MANUAL assignment mirroring that balance. Idempotent: students
// that already have an active assignment are left alone, and the run reports what it did.
import { Database } from "bun:sqlite";
import { join } from "node:path";

const DB = process.argv[2] ?? join(import.meta.dir, "..", "db", "school.db");
const db = new Database(DB);
db.exec("PRAGMA journal_mode=WAL");

const head = db.prepare("SELECT id FROM fee_heads WHERE active=1 ORDER BY id LIMIT 1").get();
if (!head) { console.error("no active fee head"); process.exit(1); }

// overdue invoice balances per Grade 8 student (same register the defaulters_ageing report reads)
const rows = db.prepare(`
  SELECT s.id student_id, s.first_name || ' ' || COALESCE(s.last_name,'') name,
    ROUND(COALESCE(SUM(i.balance), 0), 2) balance
  FROM students s
  JOIN grades g ON g.id = s.grade_id
  JOIN invoices i ON i.student_id = s.id AND i.status = 'Overdue'
  WHERE g.name = 'Grade 8' AND s.status = 'Active'
  GROUP BY s.id HAVING balance > 0 ORDER BY balance DESC`).all();

let added = 0, skipped = 0;
for (const r of rows) {
  const existing = db.prepare(
    "SELECT COUNT(*) c FROM bnr_fee_assignments WHERE holder_type='student' AND holder_id=? AND status='active'").get(r.student_id).c;
  if (existing) { skipped++; continue; }
  db.prepare(`INSERT INTO bnr_fee_assignments (holder_type, holder_id, academic_year_id, fee_head_id, amount, due_date, status, source, reason, created_by, created_at)
    VALUES ('student', ?, (SELECT id FROM academic_years WHERE is_current=1), ?, ?, date('now'), 'active', 'MANUAL', 'mirrors the overdue invoice balance (both-ledgers-agree invariant, K23d)', 'system', datetime('now'))`)
    .run(r.student_id, head.id, r.balance);
  added++;
}
console.log(`class-8 sub-ledger: ${added} MANUAL assignments added, ${skipped} already had one, ${rows.length} Grade 8 students with overdue invoice balances`);
