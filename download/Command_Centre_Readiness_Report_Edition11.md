# LearnX AI Command Centre — Readiness Report · Edition 11

**Edition 11.0 · "Say It Your Way" · 30 November 2026 — built to the Edition 11 PDF
(§E1–§E6, prompts M37–M41, kit tests U01–U18 + journeys Y01–Y07) and verified live
with the model on by default. Nothing outside the Edition 11 scope was changed.**

Edition 11 lets every person talk to the Command Centre the way they actually speak:
misspellings, short forms, Hinglish, follow-on questions, two requests in one message —
and parents and class teachers get answers about their own children and classes in their
own words, ending in real documents.

## What was built (mapped to the PDF)

- **§E1 The understanding layer (M37)** — one layer wraps every interpreter (the
  deterministic rules and the model behind the safety gate) with the six steps: Clean
  (polite prefixes off, short forms, Hinglish words, spelling fixed against the school's
  own vocabulary — never names or numbers) → Split ("… and …", "then", "also"; a pronoun
  step borrows the step before it) → Follow on ("what about…", "same for…", "and
  yesterday?" refine the last answer's arguments) → Route (parents → own child, teachers
  → own sections; "why / which / trend / vs" → the Analyst) → Interpret → Explain (the
  understood values, the corrections, "understood your Hinglish", the refinement — shown
  to the person). Vague text ("fee thing for 9a") never reaches a dead end: a
  "Did you mean…?" card offers up to four runnable sentences from the role's own
  commands and the report catalogue.
- **§E2 The Analyst (M38)** — `analyze` (READ): parseAnalysis reads metric / split-by /
  operation / period / comparison from the sentence and runAnalysis reads the module
  ledgers directly (fee collection, expenses, attendance, admissions… split by day,
  week, month, campus, mode, class, student…). Role-aware: a teacher cannot analyse
  money and parents do not get the Analyst at all (her own child's fees instead);
  refusals win over rewording.
- **§E3 Parents and class teachers (M39)** — five new kit commands (63 total): a parent
  sees only children linked to their account (`my_child_overview`: attendance with the
  75% rule, fees due, last exam average, next exam, today's timetable, transport — plus
  advice; `child_fee_statement`: a real FEE STATEMENT document with heads, payments with
  receipt numbers, balance, amount in words, PDF/Excel; `request_child_leave`: a letter
  to the class teacher in the parent's own words, with exam-that-day warnings); a class
  teacher gets `my_class_today` (on roll, attendance state, below-75%, leave notes from
  parents, own periods). A parent naming another family's child is refused with the list
  of their own children; the teacher's Analyst answers are limited to their own
  sections.
- **§E4 Several things in one message (M40)** — "day book for October and download it as
  Excel" runs both steps; "collect … and print the receipt" shows "After approval I will
  also: print the receipt" on the plan and the receipt prints by itself after approval;
  "absent students today, then inform their parents" lists then plans the messages;
  "income vs expense this month" is one comparison, not split. Steps run in order and
  stop at the one that needs the person.
- **§E5 One clear way to read every reply (M41)** — every card reads the same in the
  Canvas, over the API and over MCP: kind chip (ANSWER · ANALYSIS · YOUR CHILD · YOUR
  CLASS · NEEDS YOUR APPROVAL · ONE DETAIL NEEDED · DID YOU MEAN …), "I understood"
  chips with the corrections and the reuse, headline + summary sentence on every READ,
  KPI tiles, an honest chart (bars/line), "What stands out" insights, follow-ups. The
  welcome card is by role with tappable examples (Ask · Analyse · Do), and the phone
  keeps two tabs with zero sideways scroll at 390 px.
- **§E6 API, MCP and tests** — POST /say carries `run_id` follow-ups; the answer card
  carries `understood` meta so MCP's `structuredContent.understood` is filled; suggest →
  needs_input with did-you-mean candidates; plan.then visible over MCP; kit OpenAPI
  11.0.0 (Turn/Answer schema); the kit's golden set v11 (58 items) runs through the
  product's understanding layer.

## Verification (all green, 30 Nov 2026, model on by default)

- **t89 U-suite (the kit's U01–U18, live): 22/22** — cleaning with corrections shown,
  Hinglish days, campus and period follow-ons, the Analyst (rank/why/trend), role
  refusals, two-steps-in-one-message, no dead ends, a summary on every READ, the parent
  journey (overview + statement document + leave note reaching the class teacher),
  own-children guard, teacher-section-limited analysis, refusals winning over
  rewording.
- **Golden v11: 58/58** · **t88: 30/30** · **e10: 20/20** · **fx: 16/16** · **cc7 live:
  11/11** · **guard probe: 23/23 correct** (parent own-children refusals, teacher
  section limits).
- **Browser journeys Y01–Y07 (agent-browser, live)** — welcome by role (admin /
  principal / parent each get different examples) and tapping one runs it; the typo
  "collction" with the fix shown and the full reply anatomy; "what about last month?"
  reusing the question and saying so; "fee thing for 9a" → Did you mean → tap →
  answered; "collect … and print the receipt" → the plan names both steps → one
  approval → **the receipt prints by itself** (fee table, words, balance before/after
  consistent); the parent's leave note reaching the KG 1-B teacher's "my class today";
  390 px with the Conversation/Workspace tabs and zero sideways scroll. Evidence:
  `download/task89-evidence/shots/`.
- **Full regression in sequence, all green**: t67 95 · t68 80 · t69 32 · t70 38 ·
  t72 59 · t73 37 · t74 53 · t75 46 · t76 60 · t77 36 · t78 20 · t79 18 · t80 61 ·
  t81 35 · t82 14 · t83 39 · t88 30 · e10 20 · fx 16 (log:
  `scripts/full_regression_task89.log`; the four count assertions re-run green after
  adaptation).
- **Kit mirror** — the product's cc-kit carries the kit's seven golden sets
  (176 pre-E11 + 58 E11 = 234 items) and the five E11 registry definitions; the kit's
  own suites: golden 234/234, mock eval 230/234 (98.3% ≥ 95%), raw 172/176 — the PDF's
  exact numbers.
- **tsc: 0 new errors vs main (byte-identical error lists; 0 in the Command Centre
  file; the 921-error pre-existing baseline predates Edition 11)** · **`npm run build`
  EXIT 0 (133 MB package)**.

## Real bugs found and fixed while verifying

1. **The document view printed money 100× too large** — `fmtCell` formatted RAW paise
   as rupees (₹16,00,000 for ₹16,000) while the server's PDF/Excel/CSV/HTML were
   correct. Money now divides by 100 exactly like the server's `money()`. Found in the
   Y05 browser journey; the receipt now shows ₹6,000 / "Rupees Six Thousand Only" /
   balance ₹6,000 consistently.
2. **seed_e3 was not idempotent** — it checked a non-existent endpoint shape and always
   collected ₹6,000, so a second run doubled Diya's assignment. It now reads
   /api/bnr/desk/summary and skips what exists; the doubled data was reverted through
   the product's own cancel path (assignment cancelled, test receipt voided).
3. **Date flakes (the Task 88 class)** — the U-suite's "aaj"/"kal" assertions hardcoded
   2026-11-27/26; they now compute today/yesterday at run time. The U14 statement check
   self-seeds its data through the product path.
4. **Stale suite counts** — t74/t76/t77/t80 asserted "58 kit definitions" from
   Edition 9/10; Edition 11 registers five new commands (63). Adapted and re-run green.

## Honest limits

- `GET /api/v1/cc/brief` still throws "no such table: attendance" — pre-existing since
  Task 73, outside Edition 11, not changed.
- "attendance of 9A" is headed with the date 2026-11-01 rather than today (observed,
  not investigated — outside the E11 scope; the numbers themselves are today's).
- The kit zip ships no engine `test/` directory, so the PDF's "126 engine tests" cannot
  be replayed here; the golden, eval and e2e scripts it does ship were all run.
- The teacher's "my class today" shows one leave-note line per suite run (the U15/Y06
  journeys each file a note for Anaya on 1 Dec) — cumulative demo data, not a
  duplication bug.
