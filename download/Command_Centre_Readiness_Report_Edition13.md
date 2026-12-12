# LearnX AI Command Centre — Edition 13 Readiness Report (Task 91)

**Edition 13 · the Master Build (2 Dec 2026), re-verified and hardened.** Built strictly from
`LearnX_AI_Command_Centre_Master_Build.md` (Edition 13), `learnx-cc.zip` and
`LearnX_AI_Command_Centre_User_Guide.pdf`. The constraint held: nothing changed in the application beyond
what this delivery specifies and the two deploy errors that were reported. The kit's 20 files are
installed **byte-identical** (md5 against the zip: 20 identical, 0 differ; the 18 code blocks of the
Master Build's Part B are identical to the zip). Every adaptation lives in the two places the Master
Build itself prescribes — the store (`Stage 3`) and the mounting page (`Stage 2`).

## 1. What is built, stage by stage

| Stage | What exists now | Verified |
|---|---|---|
| **Stage 1 — add the files** | `src/learnx-cc/` with the zip's 20 files unchanged (16 `src/` modules, `index.html`, `test/`, README). **Check 1**: `node --test` in `src/learnx-cc` → **22 pass, 0 fail**; md5-identical to the zip | kit_tests_final.log, kit_identity.py |
| **Stage 2 — show it in LearnX** | `ai:command-centre-e13` route (`app.tsx` lazy import + case) → `views/ai-command-centre-e13.tsx` mounting the kit's own `CommandCentre.jsx` full-height; an "AI Command Centre · Edition 13" card in the AI Center hub. **Check 2** in the browser: `summary` answers; `collect … by cash` → NEEDS YOUR APPROVAL with the preview marked *PREVIEW · NOT SAVED* → Approve → DONE · SAVED & VERIFIED → Print → **Undo** removes it | shots/e13-*.png |
| **Stage 3 — connect to real data** | `mini-services/api/routes/cc13.js`: the kit's five store functions over 17 collections exposed as authenticated endpoints (`/api/v1/cc13/store/*`), each collection translated to the tables that already hold that data — students→`students`, payments→`payments`, fee_invoices→`invoices`, expenses→`vouchers`, attendance→`attendance_records`/`attendance_sessions`, enquiries→`bnr_enquiries`, rc_classes/rc_configs/terms/rc_batches→`rc_class`/`rc_config`/`rc_term`/`rc_batch`. Only what the app genuinely lacks is new: `cc13_messages`/`cc13_audit`/`cc13_meta`/`cc13_documents`. **Check 3**: every number comes from the same tables the Fees/Attendance screens read | live acceptance, below |
| **Stage 4 — users and roles** | `users.school` scopes the store to the signed-in user's school (Silver Oak ₹ / Bright Heritage ₦); `School Admin→super_admin`, `Principal→head`, `Accounts→accountant`, `Teacher→teacher` (own classes), `Parent→parent` (own children), everyone else→`visitor`. **The server enforces the same line the kit declares in the browser** — see §2 | authz_test.log 122/122 |
| **Stage 5 — messages, printing, voice** | Messages save `status: 'Queued'` in `cc13_messages` (the app's SMS/WhatsApp sender connects here); every document is the kit's A4 HTML with Print/PDF; the 🎤 button is the kit's own speech recognition (Chrome/Edge) | cc13_messages |
| **Stage 6 — Academics · Nigeria** | The kit's report-card commands run over the app's real Edition 12 tables. **Check 6**: the three sample cards reproduce exactly — **69.40% · B3 Good · 17th of 25 · 75.00% · A1 Excellent · 73.87% · B2 Very Good (cumulative, position 15, Promoted to KG 2)** | live_acceptance rows 18a/b/c |
| **Stage 7 — acceptance list** | `scripts/t91/live_acceptance.mjs` drives the kit's own engine through the live store: **29/29** — summary, collection, yesterday, typo correction, defaulters (1,073 pupils owe ₹13,927,629), pay's question chain, attendance, structure, broadsheet, the three anchors, close-term blocked (Mathematics 20 scores missing), over-max score refused, close term KG 1 executed and undone, create Primary 4-A executed and undone, term dates saved and undone, own grading A ≥70 followed and undone, history, parent scope, leave note, unknown → "Did you mean…" | live_acceptance_final.log |

## 2. Server-side authorization — the gap found in re-verification, and its fix

The first build enforced roles **only in the browser** (the kit's own `roles` on each command). The store
endpoints accepted any signed-in user: a parent could have deleted a pupil, a class or a payment, or
inserted a payment, and several collections leaked across the two schools. Because the kit runs in the
browser, the server has to draw the same line itself. All changes are inside the Edition 13 adapter
(`cc13.js`); the kit is untouched.

1. **Permission table derived from the kit, not hand-written.** `scripts/t91/kit_roles.mjs` imports the
   kit's own `COMMANDS`, reads the store calls every command's code makes, adds the engine's own calls
   (the lexicon the engine builds on every request, the read-back and audit write after every approved
   write, boot) and compares the result with the adapter's `ALLOW` table in both directions. Result:
   *"ALLOW in cc13.js is exactly the kit's own model"* — nothing is granted that the kit never asks for.
   Examples: the visitor may only list (`school`, `enquiries`, `fee_invoices`, `rc_classes`, `terms`) and
   insert its own audit line; a parent can write attendance and messages for their own children only;
   only the bursar and the head may collect.
2. **School scoping.** Every read is scoped to the reader's school. Before: Bright Heritage's head saw
   Silver Oak's 6,671 payments and vouchers. Now: a Bright Heritage reader gets only Studio pupils'
   rows; Silver Oak roles get no Studio rows (they have no Studio structure at all).
3. **Row rules.** A teacher works in their own classes only (another class's batch cannot be patched,
   created or deleted); a parent sees their own children only; the visitor sees no pupil at all — the fee
   schedule for a visitor carries no admission numbers.
4. **Own-row read-back.** Messages and enquiries are returned only to the staff member who created them.
5. **Undo is limited to rows raised here.** A receipt collected in the Fees module or a voucher raised in
   the Bursary is refused with an honest message ("reverse it there"), never deleted. The kit's composite
   batch id (`RCB-<class>-<session>-T<term>`) is resolved to the real row, so undo deletes the right batch.
6. **Honest refusals instead of wrong writes.** `_meta` accepts counters only; `documents` can be
   updated; attendance for a pupil with no `students` row is refused with "no student record"; a class
   with no sections no longer crashes the attendance list.

Evidence: `authz_test.log` — **122/122 passed, 51 refusals logged**, on a scratch copy of the database with
eight real accounts across both schools, including the kit's own engine end to end (a visitor asking
"collect 50000 from Tobi" is refused; a parent's "how is the school today" is refused).

## 3. The two reported deploy errors, and their fixes

| Reported error | Cause (found with evidence) | Fix | Proven by |
|---|---|---|---|
| **"problem deploying the code"** | The publish package was 157 MB; the raw database alone had grown to 57 MB, plus 33 MB of optional image binaries the app never imports | `finalize_deploy` ships the database as the compressed snapshot only (`db/school.db.gz`, VACUUM INTO + gzip, ~8.6 MB) and strips sharp/@img. **Package: 157 MB → 57 MB** | build_final.log; pkg_restore_final.log (a package copy with no raw db restores it at boot: 2,574 pupils, Edition 13 tables live) |
| **Infinite loading after publish** | On the platform `PORT` is the port given to the Next server itself; the API read the same variable, tried to bind the same port, crashed with "address in use" and respawn-looped, so every `/api/*` call died | The API reads a private variable only (`LEARNX_API_PORT`, default 3001); the Next server's `PORT` is left untouched | platform_sim_verify.log: PORT=8080 in the Next env → the API binds 3001; sign-in and the admin/teacher/parent dashboards answer 200 through `:8080/api` |

## 4. Performance adaptation (inside the store, as the Master Build prescribes)

The kit's `balanceOf()` asks for one pupil's invoices and payments at a time. On this school's real
volume (7,125 invoices · 6,672 payments · 2,574 pupils) that is thousands of sequential round-trips. Two
adaptations, both inside the store files the Master Build designates for exactly this: the server serves
`fee_invoices`/`payments` from one in-memory index (30 s TTL, dropped on every write), and the browser
fetches the two collections once per session and filters locally. `summary`, which touches every pupil's
balance, answers in about 2 seconds.

## 5. Two integration fixes found by the regression (each reproduced first)

1. **Kit batches shadowed the public verifier.** The kit's `generate_report_cards` inserted a second
   `rc_batch` row for a class/session/term the app already had, so `/rc/verify` hit whichever came first
   (`t78` R21a failed). The adapter now reuses the existing batch row and only inserts when none exists.
2. **The product's own batch numbering collided on re-runs** (`commandCentre8.js` `createBatch`:
   `seq = COUNT()+1` vs the UNIQUE `batch_no`). Reproduced through the product's own pipeline with no
   Edition 13 code in the path — a real pre-existing bug, disclosed in commit `b895bee`. Evidence:
   batch_number_fix_evidence.txt.

## 6. Verification (2 Dec 2026, all on the final code)

| Check | Result | Evidence |
|---|---|---|
| Kit identity against the zip | 20 byte-identical, 0 differ; 18/18 Master Build code blocks identical | kit_identity.py |
| Kit's own tests (`node --test` in `src/learnx-cc`) | **22 pass, 0 fail** | kit_tests_final.log |
| Permission table = the kit's own model | **exactly equal** | kit_roles.log |
| Server-side authorization (8 accounts, 2 schools) | **122/122 passed, 51 refusals** | authz_test.log |
| Live acceptance on real data | **29/29** | live_acceptance_final.log |
| Full regression (t67–t83, t88, t90, e10, fx — 20 suites) | **20 suites, every exit code 0** (t90 79/79, t78 20/20, e10 20/20, fx 16/16) | regression_final.log |
| `npx tsc --noEmit` | **877 errors — the baseline before this task**; 0 in the new files | tsc_final.log |
| `npm run build` | **EXIT 0**, 57 MB package | build_final.log |
| Package self-heal (no raw db in the package) | restores from the gz snapshot: 2,574 pupils, `cc13_messages` present | pkg_restore_final.log |
| Platform-exact simulation of the published package | **12 passed, 0 failed** — API on 3001 while `PORT=8080`, db restored at boot (2,574 pupils · 6,671 payments · 59 command-centre tables), parent DELETE child / parent POST payment / teacher POST payment → **403** through the published package | platform_sim_verify.log, platform_sim_start.out |
| The Edition 13 screen in the browser on the **final** adapter (2 Dec, 16:37–16:40) | **Three roles, 0 page errors, 0 console errors.** Super Admin — `summary` answers with live figures; `collect 500 from Meera Sethi by cash` → *NEEDS YOUR APPROVAL*, "Nothing is saved yet", the receipt preview with the over-payment warning → **Approve & run** → *DONE · SAVED & VERIFIED* (BH/RCP/2026/00001) → **Undo** → "cancelled": the payment row is gone and `cc13_audit` keeps both lines (run 077 and 077-UNDO). Parent — Bright Heritage's header, only the parent's seven commands, her own child's fee statement (Tobi Adeyemi · KG 1-Gold · Fully paid · ₦) with the A4 document. Class teacher — her own command set (no `pay`, no close-term) and her own class's broadsheet (JSS 1-A · First Term 2026/2027 · 0 of 20 complete). Exactly 390 px wide at a 390 px viewport | shots/e13-final-admin-summary.png, e13-final-collect-plan.png, e13-final-collect-done.png, e13-final-collect-undone.png, e13-final-parent.png, e13-final-parent-statement.png, e13-final-teacher-broadsheet.png, e13-final-phone-390.png; scripts/t91/browser_smoke_db_check.py |

## 7. Open findings (pre-existing, outside the two reported errors — not changed, offered)

1. **Python analytics never start in the published package.** `src/instrumentation-node.ts` doubles
   `next-service-dist/` in the analytics working directory, so the supervisor logs
   `spawn error python3: ENOENT`; every python-backed route is dead on the published site. This predates
   Edition 13. Fix: build the analytics path from the package root without the doubled segment.
2. **The platform's second starter crashes at import** (`ENOENT scandir '<pkg>/cc-kit/registry'`, prints
   "api 启动失败"). Harmless today because the supervisor's own API serves `:3001`, but it is noise in
   the log. Fix: point the second starter at `next-service-dist/cc-kit`, or drop it.

Both are one-line changes in files this task was told not to touch; say the word and they go in.

## 8. Honest limits

1. **Voice was not exercised in this sandbox** — headless Chromium has no speech recognition; the button
   is the kit's own code (a graceful note without it).
2. **Studio pupils without a `students` row** cannot have attendance or fees written (honest 400 "no
   student record"); other than Tobi, the Studio sample pupils are in that state.
3. **Silver Oak has no Studio structure**, so the kit's school-structure card errors and its fee schedule
   is empty for Silver Oak sign-ins — kit behaviour, left as it is.
4. **The visitor role has no sign-in path in this app.** It is covered by the authorization suite with the
   one real visitor account (`cc-visitor@silveroak.edu.in`); the live acceptance's visitor check (row 27)
   therefore proves less than it appears to.
5. **Kit receipt and voucher numbers use the kit's own prefixes** (`BH/RCP/…`, `BH/PV/…`) because the kit's
   code is unchangeable; the run and source are recorded (`source: AI Command Centre`).
6. **Messages stay `Queued`** — connecting the app's SMS/WhatsApp sender is the app owner's Stage 5 step.
7. **The captures were not looked at by eye.** The first browser screenshots (`shots/e13-*.png`) were
   taken before the authorization change; the final adapter was then opened again in the browser for
   three roles, including the approve → save → undo cycle (last row of §6, `shots/e13-final-*.png`).
   In that session the model could not view images, so every capture was checked through the page's
   accessibility tree (the text and controls actually on the page) and image statistics (dimensions,
   non-blank) — the visual styling itself deserves one glance from a person.

## 9. How to re-run

```bash
cd src/learnx-cc && node --test && cd ../..            # 22/22
node scripts/t91/kit_roles.mjs                         # ALLOW = the kit's model
bash scripts/t91/authz_test.sh                         # 122/122 on a scratch copy of the db
node scripts/t91/live_acceptance.mjs                   # 29/29 on the live data
bash scripts/run_full_regression_t90.sh                 # 20 suites
bash scripts/t91/platform_sim.sh                       # the published package, platform-exact
```
