# Command Centre Readiness Report — Definitive Edition 6.0

Date: 2026-11-19 · Scope: the three Edition 6 documents (Definitive_Edition6.pdf 78 pp, Prompt_Pack_v6.md, Developer_Kit_v6.zip). Nothing outside the Edition 6 delta was changed.

## 1. What shipped (the v5 → v6 delta, exactly as the documents order it)

| Requirement (doc ref) | Where it lives | Evidence |
| --- | --- | --- |
| M25 conversation layer + interpreter (§W4, kit conversation.js/interpreter.js) | `mini-services/api/routes/commandCentre6.js` — `interpret6`, `interpretEdit6`, `createModelInterpreter6`, `createConversations` port; POST `/api/v1/cc/conversations/say` + `/respond` | t75 42/42 (K21–K34 equivalents) |
| Typed cards only, one route table (§W3.1) | say/respond return `answer · clarify · plan · note · refusal · error`; the UI renders cards, never parses model text | t75 K21–K34; browser journeys |
| One clarify per missing REQUIRED field, options from real module lists; bare reply fills; "them" = last result set; read-before-write chaining; error recovery (campus options / did-you-mean + nothing written / who can) | commandCentre6.js `proceed/fillField/clarifyCard/resolveVoucherArg` | t75 K22/K23/K24/K27/K31 |
| Kit v6 registry — 12 definitions, STRICT loader (M23/§16) | `cc-kit/registry/*.json` (6 new: mark_attendance, generate_document, build_report, create_automation, daily_briefing, what_can_i_do; `required: []` added to the two core.self READ defs to satisfy the stricter E5 SDK validator — no semantic change) | t74 K01a (updated to 12); boot log "12 definitions validated+registered; catalogue 15/119 implemented" |
| Golden set 82 (50 pilot + 32 held-out), gate ≥ 95% (§W4.1) | `cc-kit/golden/held_out_v6.jsonl` + `POST /api/v1/cc/kit/golden/run6` with the kit's behaviour-level scorer (null → asked, $context/$plan → needs chain, preflight rows) | **82/82 = 100%** (en 59/59 · hi-Latn 8/8 · hi 4/4 · kn 5/5 · ar 6/6) |
| M24 Command Canvas frontend (§W3) | `ai-command-centre.tsx` — three panes (conversation · live result · trace), ≤1280 trace on demand, <900 tabs, light/dark, 390 px, Enter/⌘K/Esc, voice push-to-talk, degraded banner, Preview Studio (version chips + hash, diff, click-to-edit, 🔒 locked, edit bar, adaptive approval box: Approve & run / OTP + reason / Submit for approval), nine-stage trace + proof box, views (Approvals / Run history / Automations / Command health) | tsc 877 baseline unchanged; browser: E01–E12 core journeys (instant answers, clarify chains, plan gates, bilingual circular preview, report parity, responsive 390 px, dark, zero console errors) |
| Edit-by-text on any preview; locked → CC-LOCKED-FIELD (K25/K26) | E6 route `/runs/:id/preview/edit {text}` (mounted before the E5 ops route; ops-only falls through) | t75 K25a/K26 |
| mark_attendance through the attendance module (K30) | E6 adapters (roster preview → submit → verify) + **necessary fix: `attendance.js` was querying columns that do not exist (`session_date`, `total`, `present`, `submitted_by`; live `/api/attendance/today` returned 500) — realigned to the actual schema (`date`, `marked_by`, counts derived from `attendance_records`)** | t75 K30a–d |
| Automation from one sentence, caps + dry run, OTP = standing approval (K32, §9) | E6 preview/execute adapters; the OTP + reason at the gate is recorded as the standing approval (rule born enabled, approver on the rule row + proof) | t75 K32 |
| Undo through Finance (K33) | E6 undo hook in the E3 undo endpoint (expense → module cancel with reason → UNDONE + proof) | t75 K33 |
| Trace = nine canonical stages (K34, §11) | STAGE_OF remapped to the canonical nine, still derived from proof events; missing stages filled from the run lifecycle for finished writes | t75 K34 |
| Model-gateway adapter with degraded fallback (M25) | `createModelInterpreter6` — provider-agnostic `complete()`; the sandbox runs the deterministic rules (no provider configured), the adapter is the contract; runs store `interpreter_version` | golden 100% on the deterministic baseline |
| R1 load test (100 concurrent, p95 plan < 4 s, READ < 3 s) | `scripts/e6_load.py` | READ p95 **0.82 s** · plan p95 **0.88 s** (100/100 completed) |

## 2. API coverage audit (Prompt 0 task 2 — the conversation commands)

| Command | Existing service used | Gaps found |
| --- | --- | --- |
| ask_finance | BNR receipt register (the bnr_fee_collection source) — E6 adapter computes on the same tables; product `question` shape still served | none |
| get_pending_fees | defaulters ageing register + **E6 grade/min_due filter (the module report ignores `grade_id` — pre-existing gap; the adapter filters, so every surface is now class-correct)** | module report filter remains unfixed (report untouched per "no other changes") |
| create_expense / update_transaction / send_fee_reminders | Finance module APIs via the E3 pipeline (unchanged) | none |
| mark_attendance | attendance module (fixed to the real schema) | none |
| generate_document / build_report / create_automation / daily_briefing / what_can_i_do | E6 adapters on the student roll, the report sources, cc_automation, toolsFor | PNG rendering of circulars still needs the print engine (PDF bytes stored; HTML/PDF viewer unchanged from E5) |
| get_route_buses | transport connector stays RED — hidden by design (E11c verified) | transport API gap unchanged (documented since E4) |

## 3. Provenance, gateway, scope decisions
- Provenance: unchanged from E4/E5 (record_provenance + proof ledger; every record carries "Generated by LearnX AI Command Centre" + run_no).
- Model gateway: deterministic interpreter is the implementation and the degraded-mode fallback; `createModelInterpreter6` is the pluggable contract (deck default OpenAI / GLM) — no provider credentials exist in this sandbox.
- Scope: the kit's scope model (aggregate / record / single_campus) is honoured via a `kitScope` option on the E5 run starter — aggregate + record commands run across campuses under "All HQ"; single-campus writes ask (F8).
- The 6 new definitions map kit permission keys → LearnX roles (PERM_ROLES table in commandCentre6.js); generate_document is APPROVE in the product mirror (mass communication → OTP + reason, kit K28).

## 4. Hypotheses H1–H5 (§17.2 recording replay)
Confirmed and fixed in Edition 4 (colon route, raw ids, scope, Pending, UTC) — re-verified green: t73 35/35, t74 53/53.

## 5. Verification summary
t75 **42/42** (K21–K34 + golden gate) · t74 53/53 (K01a updated to 12 defs) · t73 35/35 (FX4 now compares the grade-filtered register — the card was already right, the old test compared against the unfiltered report) · t72 59/59 · t67 95/95 · t68 80/80 · t69 32/32 · t70 38/38 · tsc 877 baseline · webpack build EXIT 0 (38.2 s) · deploy package carries the backend bundle + DB snapshot + cc-kit · load 100-concurrent p95 < 1 s both classes.

## 6. Known gaps and risks
- Browser E2E: the kit's E01–E12 were verified through the real UI for the core journeys (instant answers, clarify chains, plan gates, bilingual preview, report parity, 390 px, dark, zero console errors); the OTP-box/v2-edit/rule-studio interactions are additionally covered at the API level by t75 K22/K25/K28/K32. A recorded screen journey of the full replay is not part of this sandbox run.
- The module defaulters report still ignores its grade filter (pre-existing; the CC adapter compensates — recommend a module-side fix in a future edition).
- Held-out golden honesty (§W4.1): the deterministic interpreter was ported from a kit that already tuned on these sets; 100% here is not a real-world accuracy claim. The ≥ 95 % gate on a fresh staff-written set applies to the model gateway before writes are enabled.
- Cron firing for automations still needs the scheduler (unchanged from E5).
