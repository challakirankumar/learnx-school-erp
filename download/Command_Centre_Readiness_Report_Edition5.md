# Command Centre Readiness Report
### LearnX School ERP · AI Command Centre — Definitive Edition 5.0, Phase 0 Audit
**Date:** 19 Nov 2026 · **Auditor:** Lead engineer (agent) · **Status:** R0 merged (Task 73/74), Edition 5 core delivered (Task 75 / t74)

---

## 1. Inventory (what exists today)

| Area | What exists | Where |
|---|---|---|
| Frontend shell | Sidebar + header + global search; AI Command Centre module page (Edition 3/4 cards + Edition 5 tabs: Canvas, Copilot, Studios, Automations) | `src/components/school/views/ai-command-centre.tsx` |
| Auth/session | Bearer-token sessions, roles: School Admin, Principal, Accounts, HR Manager, Registrar, Teacher, Parent, Transport Manager… | `mini-services/api/lib/auth.js`, `users` table |
| Roles & Permissions | Role arrays per command in the CC registry; module routes gate by role lists (e.g. `COLLECT_ROLES`, `FIN`) | `lib/permissions.js`, route guards |
| Tenant/campus/AY scoping | 2 campuses (HQ=1, North=2), scope header resolves "All HQ" per command class (aggregates READ; writes ask) | `resolveScope` in `commandCentre.js` |
| Immutable Audit Log | `audit_log` + activity log + **append-only cc_proof ledger** (DB triggers block UPDATE/DELETE; hash-chained, tamper-evident — K18) | `lib/db.js`, `cc_proof` triggers |
| Consent Vault | `comm_consent` per guardian × channel (WhatsApp/SMS/Email), DND; first-contact default allows all channels | `guardianConsent()` in `bnrFinance.js` |
| Communication | `comm_templates`, `comm_campaigns`, `comm_delivery_logs`; PTM booking + parent messaging | `routes/comms.js` |
| Document storage / PDF | School letterhead settings; server-side PDF engine (Edition 5: HTML-free minimal writer with embedded Noto Sans Kannada, Identity-H) | `commandCentre5.js` `buildPdfBytes` |
| Job queue | `cc_dispatch` delayed-send queue (2-minute undo window) | `commandCentre.js` |
| LLM integrations | Deterministic NLU interpreter (pluggable model gateway; graceful degradation — macros run with the gateway off, N13) | `interpret()` + kit interpreter |

## 2. API coverage audit (pilot + representative catalogue commands)

| Command | Existing endpoint/service | Gaps found → status | Effort |
|---|---|---|---|
| create_expense | `POST /api/bnr/expenses` (Posting Engine, validate-400) | none — preview uses validate-only via master-data checks; duplicate check 7 days; idempotency key | done |
| upload_attachment | `cc_attachment` table + expense link | malware scan = `scan_status` field (no AV engine in sandbox) | S |
| search_expenses | `GET /api/bnr/expenses` + report `expense_analysis` | none | done |
| update_transaction | `POST /api/bnr/expenses/:id/revise` (reverse + re-post) | none — APPROVE class, OTP/Gate 3 | done |
| get_pending_fees | `GET /api/finance/v2/reports/run?key=defaulters_ageing` | none — READ instant with result set | done |
| get_cash_collection | `key=daily_collection` (by mode/user/campus) | none | done |
| collect_fee_draft | `POST /api/bnr/receipts/preview` (validate-only exists) | draft state surfaced in CC not yet a command | M |
| send_fee_reminders | Consent Vault + `cc_dispatch` (2-min undo) | none — **≥50 recipients now escalates to APPROVE on the real preview (K14)** | done |
| generate_report | 15+ report keys in the Finance Report Centre | none — parity verified vs module totals (N4) | done |
| ask_finance | `POST /api/bnr/ai/ask` + governed metrics | none — answers cite source report + filters | done |
| register_student | `POST /api/bnr/students/quick-admit` (Duplicate Guard, seat matrix, fee structure) | none | done |
| update_student_field | students module | audited diff not a CC command yet | M |
| mark_attendance | `attendance_sessions/records` (SUBMITTED/APPROVED) | CC adapter pending (catalogue) | M |
| get_absentees | attendance records | READ adapter pending | S |
| add_staff / get_leave_balance / list_incomplete_timesheets | HR deep module (`/hr /salary /leave`) | CC adapters pending | M |
| create_assignment / get_missed_submissions | LMS deep routes | CC adapters pending | M |
| draft_announcement / send_announcement | `cc_dispatch` + comm templates | none | done |
| get_route_buses | Transport module | **connector RED → command hidden (K01)** — no route API yet | L |
| Exam pack (12 commands) | Examinations, Timetable, question-paper-service, Results Hub | schedule/seating/invigilation/hall-tickets/marks/results/publish — next release (R2 per §25) | L |
| Studios (4) | Document/Report/Message/Import Studios | **delivered (N3–N6)** incl. bilingual PDF, parity + formula Excel, stop-when-paid campaigns, 37/40 import with error file | done |
| Automations | `cc_automation` + standing approvals + caps | **delivered (N7, K19)** — within caps runs on standing approval; outside waits | done |

**Cross-cutting support check:** draft state ✓ (cc_dispatch drafts, DRAFT watermark until approved) · validate-only ✓ (previews built without writes; module 400s reused) · idempotency keys ✓ (`cc_execution`, replay verified K10) · reversal/cancel ✓ (expense revise/cancel, 2-minute message undo, UNDONE state).

## 3. Provenance approach (decision)

**Link table `record_provenance`** (entity_type, entity_id, cc_run_id, action, approved_by) — chosen as the least invasive option: zero schema changes to the 25 business modules, every created/updated/sent record links to its run, and "Created via" filtering works with one JOIN. PDFs and messages carry the footer/tag **"Generated by LearnX AI Command Centre · CC-YYYY-nnnnnn"**.

## 4. Model gateway decision

The deterministic NLU interpreter remains the product interpreter (EN/Hinglish). **Edition 5 adds the kit interpreter layer** (multilingual EN/HI/KN/AR + the refusal set G033–G037) with args translated through entity resolution (visible names → ids, paise → rupees). A provider-agnostic gateway slot is reserved; the golden runner (**50/50 = 100% ≥ 95% gate**) pins interpretation behaviour regardless of provider. Numbers never come from the model — only from tool results (report APIs).

## 5. Kit mapping (Edition 5 — where each kit file lives in LearnX)

| Kit file | LearnX implementation |
|---|---|
| `engine/src/core.js` | Error envelope `ccEnvelope` + sha256 chain (commandCentre.js) — codes identical |
| `engine/src/access.js` | Capability Profile `/me/capabilities` + `preFlight` + OTP/dual-control policy |
| `engine/src/resolve.js` | `resolveScope` (All-HQ rule) + `resolveGradeRef`/`resolveExpenseRef` (did-you-mean) + `kitArgsToProduct` |
| `engine/src/ledger.js` | `cc_proof` hash chain + append-only triggers + `cc_preview` versions + `cc_run_state` trigger log |
| `engine/src/connectors.js` | `cc_connector_health` + boot/hourly contract tests; RED hides commands |
| `engine/src/adapters.js` | `executeStep` per function (existing module APIs, user token) |
| `engine/src/engine.js` | `executeRun` orchestrator (re-validate, idempotent, verify, true states) |
| `engine/src/automations.js` | `/api/v1/cc/automations` + fire (caps on the real preview, K19) |
| `engine/src/server.js` | All 18 OpenAPI paths live with slash sub-paths (`/preview/approve`…); colon route 404s (K20) |
| `kit/registry/*.json` | `mini-services/api/cc-kit/registry/` — loaded by a STRICT validator; invalid definitions fail the load |
| `kit/catalogue.json` | 119 commands registered (15 implemented today, per-pack gating) |
| `kit/golden/finance_pilot.jsonl` | Golden runner endpoint — 50/50 exact function + required args |
| `kit/db/schema.sql` | 25-table SQLite adaptation incl. `cc_run_state`, `cc_trace_event`, `cc_output`, `cc_automation`, `cc_macro`, `cc_copilot_pref`, `cc_delegation`, `cc_policy`, `cc_knowledge_doc`, `cc_feedback`, `cc_manual_baseline`, `cc_proof_anchor` |
| `kit/api/openapi.yaml` | Every path implemented (+ `POST /runs/{id}/approver/decide` with REQUEST_CHANGES / EDIT_AND_APPROVE / DELEGATE, `/outputs`, `/trace`) |

## 6. The 17 Nov 2026 recording — H1–H5 verdicts (confirmed in R0, re-verified)

| Hypothesis | Verdict | Fix |
|---|---|---|
| H1 colon route `/preview:approve` | **Confirmed (root cause)** | slash sub-paths + CI route test (K20) |
| H2 adapter calls missing endpoint | Confirmed for transport | connector contract tests; RED hidden (K01) |
| H3 "All HQ" as campus id | Confirmed | scope resolver (K02/K05) |
| H4 raw numbers as ids | Confirmed | entity resolution by visible names (K03/K04) |
| H5 run looked up by display no. | Confirmed | UUID/integer id in APIs; run_no display only |

All three recorded commands now succeed (t74 K02/K03/K04 + demo replay pattern).

## 7. Risks & next steps

1. **Transport route API** is the only RED connector — build it, then `get_route_buses` appears automatically once GREEN (N12 mechanism).
2. **Exam pack (12 commands)** is the largest remaining catalogue block (R2): the deterministic question-paper-service and Results Hub exist; adapters + golden sets per pack follow the SDK (`npm run cc:new`).
3. **PNG render** depends on `pdftoppm` in the deployment image (fallback: 503 with a clear message).
4. **Scheduling** (cron firing, 8 am briefing delivery) needs the platform scheduler outside this deployment; firing + proof are API-complete.
5. **Kannada/Hindi/Arabic fonts**: Kannada embedded (OFL); Hindi/Arabic fonts must be added to `cc-kit/fonts/` the same way before those print templates ship.

**Gate status (§25.1):** Finance pilot golden **100%** (≥95% required) · 0 permission bypasses (adversarial refusals G033–G037 + teacher/parent probes) · proof coverage 100% (OUTPUT/EXECUTED/ANSWERED events hash-chained) · Command Health GREEN for all enabled commands.
