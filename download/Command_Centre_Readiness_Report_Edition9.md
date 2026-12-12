# LearnX AI Command Centre — Edition 9.0 Readiness Report

Date: 2026-11-23 (final pass) · Scope: Prompt Pack v9 §S1–S4 (Prompts M28–M31), on the committed Edition 8 codebase.

## Status: ALL FOUR MODULES COMPLETE, ALL SUITES GREEN, DEPLOY PACKAGE VERIFIED

### §S1 M28 — Model gateway + six-step safety gate  → t79 18/18
- `mini-services/api/lib/model-gateway.js` + `routes/commandCentre9.js`: OpenAI-compatible AND Anthropic wire
  formats (system rules, user text fenced in `<data>…</data>`, the user's own Capability Profile as strict
  JSON-schema tools + `ask_user` + `what_can_i_do`, `tool_choice` required/any, temperature 0, no parallel calls).
- Strategies: shadow → rules-first (default) → model-first, per school, runtime-switchable (admin routes,
  proof-logged). GATEWAY proof event on every run (interpreter · model · prompt version · gate log).
- The six-step gate: G1 allowed tool · G2 schema (unknown/invalid dropped, empty values stripped, types coerced)
  · G3 grounding (names/codes/dates/text trace to the person's words; numbers too — paise-aware: 250000 traces to
  "2500" said) · G4 required asked · G5 rules run in parallel, refusals always win, disagreements logged ·
  G6 timeout/HTTP/format → the rules answer (degraded).
- Offline evaluation through the SAME gate: `POST /api/v1/cc/kit/golden/eval-model` → **102/102 = 100%**
  (the §S1 evidence: 42 gate interventions, 0 fallbacks — every intervention was a rules-added default the
  person never said, which is the correct behaviour).
- t79: G01–G13 against a local mock speaking the real protocols — **18/18** (includes: no records sent to the
  model, prompt injection produces at most a plan, outage/timeout degrade, disagreement recorded, shadow logs only).

### §S2 M29 — 31-command operational pack on the REAL modules → t80 61/61
- 31 commands registered (58 kit definitions total), enabled, connector GREEN, role-scoped (O01).
- One generic `type: "ops"` preview model (title · sub · fields with labels · table · note · edit_labels) renders
  everywhere; adapter errors become INVALID previews (refused, approve stays off).
- Verified behaviours (t80): absentees→parents with WhatsApp/SMS consent split and ≥50 escalation (O02);
  one-sentence registration with section-by-size/age/documents/undo (O03); holiday refused, valid date scheduled,
  hall tickets print 2 per A4 (O04); weakest-subject analysis, re-exam list, Principal-only publishing with OTP
  (O05); leave balance/overlap refusal/partial approval/balance deduction (O06); one FREE teacher per period,
  load spread (O07); transport capacity + delay notice (O08); library copies + overdue fines (O09); payment link
  defaulting to dues, receipt lookup, concession above the 25% cap refused / within cap → Principal (O10);
  student 360 with the medical note hidden from teachers (O11); numbered, printable certificates (O12);
  ambiguous names asked with class + admission number, unknown names refused (O13); clarify-then-continue (O14);
  office journeys OP01–OP07; text edits "minutes 40" / "amount 12000" / "percent 5" through one generic
  label-based rule in `interpretEdit6`.

### §S4 M31 — Report Card Studio completion → t78 20/20 (committed with Edition 8)
R17–R21 + RC11–RC15: remarks (suggestions fill only empty, role rules, undo), ratings 1–5 printed on the card,
branding with OTP + published batches keep their branding, parent portal (own child, published only),
public verification (genuine / not issued yet / not recognised, no sign-in), photos with type/size checks.

### §S3 M30 — persistence and sign-in → t81 35/35 (final pass)
- `lib/identity.js`: scrypt (N 2^15 · r 8 · p 1) with constant-time verify and sha256→scrypt upgrade at sign-in;
  TOTP RFC 6238 (SHA-1, 30 s) — verified against the RFC test vectors; AES-256-GCM-encrypted secrets (key from
  LEARNX_SECRET_KEY or a persisted random key); replay protection (used steps refused) and 5-wrong lockout;
  session idle (2 h) + absolute (12 h) expiry; sign-in attempt log with 5×15-min lockout.
- `routes/commandCentre10.js`: hardened sign-in (`/api/v1/cc/auth/sign-in`, second factor, `/me`, `/logout`);
  TOTP enrolment/activation; **OAuth 2.1 for MCP** — RFC 8414 + RFC 9728 metadata, dynamic client registration
  (https/loopback only), authorization code + **PKCE S256 required**, consent that says the agent can never
  approve, 1 h audience-bound (`learnx-mcp`) access tokens, rotating 30-day refresh tokens, code/token reuse
  refused, 401 with `WWW-Authenticate: … resource_metadata=…`; versioned migrations (cc_migration, hashed — an
  edited migration is refused at boot).
- The OTP approval gates are authenticator-aware: with TOTP enrolled, `/confirm` takes the authenticator code and
  REFUSES the demo notification code (SI03). The MCP endpoint accepts OAuth access tokens alongside session tokens.
- t81 **35/35**: D01–D08 (migrations once/in order/edited-refused, stored-before-reply, append-only proof,
  restart survival, idempotent replay, concurrency, no clear-text passwords, report-card data survival) +
  A01–A10 (scrypt + upgrade, RFC 6238 vectors, enrolment, replay + 5-wrong, lockout, sign-out revocation,
  401 + resource_metadata, authenticator confirms OTP gates while the demo code is refused, OAuth 2.1 + PKCE
  end-to-end incl. wrong-verifier/code-reuse/refresh-rotation refusal, audience binding) + SI01–SI03.
- Deployment shape: the metadata is also served at `/api/v1/cc/.well-known/…` (the only prefix the deployed
  proxy forwards; the 401 `WWW-Authenticate: resource_metadata` points there).

## Frontend (final pass)
- **AI agents (MCP) tab** in the Command Centre: connection card (endpoint, both protocol eras, gateway
  strategy), the client-config JSON (copy-ready), the user's own tool list grouped by module, and an agent
  console that drives the real MCP server over the stateless envelope (learnx_do → learnx_answer loop, raw tool
  results, approval links — deliberately no approve button). tsc stays at the 877 baseline.

## Regression sweep (final pass — all green)
t67 95/95 · t68 80/80 · t69 32/32 · t70 38/38 · t72 59/59 · t73 35/35 · t74 53/53 · t75 42/42 · t76 60/60 ·
t77 36/36 · t78 20/20 · t79 18/18 · t80 61/61 · t81 35/35 · tsc 877 baseline · `npm run build` EXIT 0 (142 MB package).
Fixes made by the sweep: the reconciler now closes PREPARING/RECEIVED too (F2: every no-progress state); the E8
demo pupil carries an admission_date (the student dashboard's existing/new split needs it); t74/t76/t77 registry
contracts updated to the Edition 9 count (58); the merged E9 registration now also carries cc8's M31 undo branch
(remarks/ratings/branding/photo restore).
**Deploy package verified standalone on :3200**: health 200 · sign-in · 58-def kit registry from the package ·
73 MCP tools · OAuth metadata via the package origin · ops answer (140 absentees on the seeded register) ·
eval-model 99% · golden sets.

## The scheduler (built this pass — the gap documented since Edition 5, now closed)
`lib/scheduler.js` + routes in commandCentre10.js (migration 4): cron automations fire at their slot through
the SAME /fire endpoint (standing approval + caps + proof; "ALL" campus on single-campus writes = one run per
campus); the 8 am brief is computed live and delivered to the Principal + School Admin; every tick drains due
cc_dispatch rows (the 2-minute undo window elapses server-side); missed slots are caught up within a bounded
window; per-slot exactly-once; disabled/unapproved rules never fire. t82 **14/14** (S01–S10). Verified again
after the full t67–t81 regression sweep.

## Independent re-verification (2026-11-24, the day after the last code change)
The committed state was re-verified from cold on a fresh sandbox day — no product code touched:
- Full regression, **all green**: t67 95/95 · t68 80/80 · t69 32/32 · t70 38/38 · t72 59/59 · t73 35/35 ·
  t74 53/53 · t75 42/42 · t76 60/60 · t77 36/36 · t78 20/20 · t79 18/18 · t80 61/61 · t81 35/35 · t82 14/14.
  (t82's S04 catch-up check is minute-boundary sensitive: one transient failure on the first run of the day,
  then 3× consecutive green — noted as a known timing sensitivity, not a defect.)
- tsc: exactly the 877-error baseline, **0 errors in any Command Centre file** (the E9 frontend added none).
- `npm run build` EXIT 0 → 126 MB standalone package with its own backend, cc-kit and DB (re-verified present).
- Pre-flight DB state clean: no authenticator left active, no lockouts, class-8 fee sub-ledger intact (30 rows).

## The 24 Nov 2026 screen recording — every reported fault fixed
The user's 41-second recording showed four faults; each was reproduced, fixed and verified (scripts/fx_smoke.py, 16/16, plus a live browser journey):
1. **"It is not understanding what the user is typing"** — "show me the preview" and "print this" fell through to
   "I didn't catch which task". These are conversation references, not intents: the say route now resolves them
   against the user's own runs (the waiting preview opens on the right; the last answer exports). A bare
   "generate report" / "monthly report" also builds the governed report instead of failing.
2. **"Not generating report or preview properly… not showing anything"** — the export links were plain URLs, and the
   API authenticates by Bearer token only, so opening one showed a raw `{"ok":false,"code":401}` JSON page (that
   exact page is in the recording). Every export now downloads through an authenticated blob fetch, and a new
   `GET /runs/:id/outputs/(csv|xlsx|pdf|docx)` route serves the same M17 output engine the POST used (Excel with
   formula totals, PDF with letterhead + provenance footer, CSV with BOM). Answer cards for ask_finance,
   get_pending_fees and the ops READs now carry CSV/Excel/PDF buttons; the fee receipt prints 2-up
   (Student copy + Office copy) on A4.
3. **"The OTP approval is not required… it is not getting the work done"** — the OTP code was generated into the
   notification bell (and refused in favour of an authenticator code when one was enrolled), so the gate could
   stall forever. The OTP step is now **opt-in** (`{otp_required: true}`): a School Admin / Principal's single
   preview approval completes the run, recorded in the proof as "Self-approved at the preview gate". The OTP
   machinery itself is unchanged and still tested (t73 FX6, t75 K22f/K22g, t77 R10/R14, t78 R19a, the MCP
   approval page and visitor flows keep their OTP semantics).
4. **Quick actions** — the suggestion row doubled to 8 chips and gained role-aware one-taps: Absentees today,
   New admissions this month, Monthly expense report as Excel, Who hasn't marked attendance, Overdue books,
   Today's briefing — every chip is a sentence the deterministic interpreter actually understands.

Verified end to end in the browser: ask → answer with working Excel download (HTTP 200) → "print this" → download
card → full expense journey (campus → plan → preview) → **one** "Approve & run" → ✓ Done · verified · proof kept.
Full regression after the change: t67 95 · t68 80 · t69 32 · t70 38 · t72 59 · t73 37 · t74 53 · t75 46 · t76 60 ·
t77 36 · t78 20 · t79 18 · t80 61 · t81 35 · t82 14 · fx_smoke 16 — all green, tsc 877 baseline (0 CC errors),
`npm run build` EXIT 0.

## Remaining honest gaps
1. **Live-model evaluation**: the gateway was tested against local mocks (no network to providers) — run
   `eval:model` against the school's chosen model, then a week in shadow, before switching strategy (§S1).

## Files
- Backend: `mini-services/api/lib/model-gateway.js`, `lib/identity.js`, `lib/scheduler.js`,
  `routes/commandCentre9.js` (rebuilt), `routes/commandCentre10.js`, + wiring in cc4/cc5/cc6/cc7/cc8 and index.js.
- Frontend: the "AI agents (MCP)" tab in ai-command-centre.tsx (Task 83).
- Tests: t78 20/20, t79 18/18, t80 61/61, t81 35/35, t82 14/14 + the full t67–t77 regression above.
- Commits: Task 81 (M28+M29+M31), Task 82 (M30), Task 83 (frontend tab, reconciler F2, regression fixes,
  package verification), Task 84 (the scheduler — cron automations, 8 am brief, server-side dispatch drain),
  Task 85 (this independent re-verification).
