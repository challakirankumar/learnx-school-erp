# LearnX AI Command Centre — Tour Video Comparison & Task 93 Report

**4 December 2026 · the request: build from the (same) Edition 14 attachments and "go through the attached video very carefully and build, develop, design the AI command centre same way how it is working in the video."**

## 1. What the fresh attachments were

The three re-uploads (`LearnX_AI_Command_Centre_Master_Build.md`, `LearnX_AI_Command_Centre_User_Guide.pdf`, `learnx-cc.zip`, all 4 Dec 12:55) are **the same Edition 14 set that Task 92 built and committed** (`f772e2e`): 30 of 31 kit files under `src/learnx-cc/` are byte-identical, and the guide is the same Edition 14 document (now labelled with the fictional "Greenfield Public School"). The one real gap was found and fixed: `test/agent.test.mjs` — the file the Master Build's own **Check 1** runs (`node --test …/cc.test.mjs …/agent.test.mjs`) — had never been committed (the `.gitignore` `test` rule swallowed it; a sandbox recycle had already wiped it once, in Task 91). It is restored byte-identical and force-added, so Check 1 is now reproducible from a fresh clone: **22 pass, 0 fail**.

## 2. The Tour video, read frame by frame

`LearnX_AI_Command_Centre_Tour.mp4` (2 min 37 s, 1920×1080, no audio) is a **guided tour of the same Edition 14 product** on the fictional demo school — 8 chapters, each a scripted walkthrough of one screen. Every frame was read (16 frames at 10 s intervals, each described verbatim by the vision model, app-screen close-ups re-read a second time). The chapters:

| Ch | Video shows | The app's answer when re-walked live (below) |
|---|---|---|
| 1 Ask anything | "i want list of students of grade 8th section B" → 28 students, roll/admission/gender/parent phone, boys+girls counted; follow-up "only girls" refines | **the same command on the real data → 53 students · 26 boys, 27 girls**, the same table columns; "only girls" → the refined 27-row list, "with parent phone numbers" next-chips offered |
| 2 Whole school at a glance | `summary` → "Today · …" card, stat tiles (collected, fees, attendance, expenses), "X pupils still owe… say remind" nudge | **`summary` → "Today · 4 Dec 2026 · Silver Oak High School · 1 thing needs attention"** with the same tile set and the same remind nudge, on real figures |
| 3 Preview & approve | collect instruction → plan card "Nothing is saved yet", receipt preview (payer, amount, mode, date, balance after), Approve & run → DONE · SAVED & VERIFIED + proof, Undo | **`collect 1000 from … by cash` → NEEDS YOUR APPROVAL ("Nothing is saved yet") → receipt preview → DONE · SAVED & VERIFIED, run CC-2026-000078 + SHA-256 → Undo → receipt cancelled, payment row gone** |
| 4 Bulk work | `remind` → every parent's message previewed one by one, "Checks passed. 15 messages queued", one approval queues all; the printable SMS document | **`remind` → all 1073 messages previewed with the same template ("Dear …, school fees balance for … is ₹N. Kindly pay at the bursary or by transfer."), "Checks passed. 1073 messages queued to send", one Approve & run, the document in the preview panel** |
| 5 AI agent | "how many students in 8-B, then review queue and also who owes fees" → one card "Done in 3 steps", "How I did it", each result below | **the same sentence → "✦ AI AGENT · Done in 3 steps · I split your request into 3 steps; 3 answered. Each result is below." + "✦ How I did it · 3 steps" + the three ANSWER cards** (53 students / review queue 0 submitted / who owes fees with balances). Offline planner (no key on the sandbox) — the honest fallback the kit itself tests |
| 6 Marks entry | the score grid: one row per student, PT/NB/SE/Term Exam columns, totals+grades as you type, "95 is above the maximum" caught, unsaved bar, ABS/EX, Discard/Save/Submit | **`enter marks for 8-B mathematics` → Open score sheet → the grid auto-opens on Grade 8-B · Mathematics (CBSE parts), the same columns, Set absent/Set exempt, "● 4 unsaved changes" bar; typing 9/5/5/72 → Total 91 · Grade A1 live** (the video's exact moment) |
| 7 Review & results | the head's review queue cards (submitted/locked, Open/Return/Approve, "Approve all ready (3)"), readiness checks ✖/⚠ list, class result tiles, subject insights | **the same Review queue tab (0 submitted — no sheets submitted on this demo school), the Results tab: "STEP 1 Readiness checks" with the ✖/⚠ items per sheet, "STEP 2 Class result · Not calculated" with Class average/Highest/Lowest/Complete/Passed tiles, the Subject insights table (AVG/HIGH/LOW/PASS RATE/TOP)** |
| 8 Report cards | "term 1 report cards for 8-B" → print pack + ZIP, DRAFT until published, verification code, position/grades | **`report cards for 8-B` → "53 cards · DRAFT Not published yet — every page carries a DRAFT mark. Ordered by position. Each card has a verification code. Use Print → Save as PDF for one PDF of the class, or download the ZIP of individual cards." + the document in the preview panel** |

**Conclusion: the video shows the same product that is built; every one of the 8 chapters was re-walked live in the browser and matches.** One real defect surfaced only because of this walk (below). The tour's outer chrome (chapter cards, progress dashes) is the video's own presentation layer, not the product.

## 3. The one defect the walk found (fixed inside the Command Centre only)

`report cards for 8-B` crashed: **"Cannot read properties of undefined (reading 'average')"**. Cause: the app's own `grade_subjects` table has genuine duplicate rows for Grade 8 (same subject twice with different weekly_periods — 4 such pairs), so the adapter's `classes` carried duplicate subjects (15 with 4 dupes), and the kit's card renderer crashed on the doubled rows. Fix (in the CC store adapter only, one dedupe filter, `mini-services/api/routes/cc13.js`): each subject once, keeping the row with the most periods. The app's tables were left exactly as found. Verified live: all 24 classes deduped (8-B → 11 subjects) and `report cards for 8-B` now answers with the Chapter-8 card above.

## 4. Gates re-run on the final tree (evidence: `download/task93-evidence/`)

| Check | Result |
|---|---|
| Master Build Check 1 (both kit test files) | **22 pass, 0 fail** |
| Live acceptance on real data (`scripts/t92/live_acceptance14.mjs`) | **7/7** (8-B now shows 12 sheets after the dedupe) |
| MCP over real data (`scripts/t92/mcp_check.mjs`) | **6/6** |
| Authorization (`scripts/t91/authz_test.mjs`, scratch db copy) | **122/122** — two Task-91 expectations were stale against the kit's own Edition 14 model (the kit itself grants the parent `l` on expenses for `find`; `school_structure` is availability-gated to Studio classes): the test was corrected to assert the kit's actual behaviour — the parent lists **zero** rows of the other school's vouchers, the visitor gets the kit's "Did you mean…" card, never the structure |
| Full regression (20 suites) | **all exit 0 · 872 PASS · 0 FAIL** |
| `tsc` | **877 errors — the pre-existing baseline, unchanged** |
| Browser (the video's 8 chapters, headless) | all match; captures in `shots/` |

## 5. Honest limits

- The vision model read each frame; the browser captures were verified through the page's text/accessibility tree and image statistics (not by eye).
- The 503/401 agent fallback ("AI service unavailable — answered by the rules engine") is the sandbox's missing key, stated on the card itself; the planner's 3-step result is the kit's own A03 path.
- Build/package/platform-sim not re-run for this change (one read-side filter in the adapter); the Edition 13 deploy fixes remain in place. Voice remains untested (headless), as in every edition.
