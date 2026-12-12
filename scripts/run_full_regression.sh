#!/bin/bash
# Task 88 follow-ups — full regression runner (t67–t83 + e10 + fx + t88, the merged set).
# Runs each suite against the live API on :3001 and writes a one-line summary per suite.
cd /home/z/my-project
OUT=/home/z/my-project/scripts/full_regression_task88_followups.log
: > "$OUT"
for s in t67 t68 t69 t70 t72 t73 t74 t75 t76 t77 t78 t79 t80 t81 t82 t83 t88; do
  echo "== $s ==" >> "$OUT"
  python3 "scripts/$s/smoke.py" >> "$OUT" 2>&1
  echo "$s exit=$?" >> "$OUT"
done
for s in e10 fx; do
  echo "== $s ==" >> "$OUT"
  python3 "scripts/${s}_smoke.py" >> "$OUT" 2>&1
  echo "$s exit=$?" >> "$OUT"
done
echo "ALL DONE" >> "$OUT"
