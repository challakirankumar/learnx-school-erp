# LearnX AI Command Centre — Edition 14 Readiness Report

**4 December 2026 · built from `LearnX_AI_Command_Centre_Master_Build.md` + `LearnX_AI_Command_Centre_User_Guide.pdf` + `learnx-cc.zip` (all fresh 4 Dec uploads)**

## 1. What was built

Edition 14 upgrades the AI Command Centre to answer **any question from the school's records**, adds the **Examinations workspace** (board templates, marking schemes, one-screen marks entry, review, results, broadsheet, publishing and report cards), an **AI agent** for multi-part requests, and an **MCP server** for other AI tools. The kit (31 files) is installed **byte-identical** under `src/learnx-cc/`; the store adapter `mini-services/api/routes/cc13.js` connects it to the app's real tables.

- **Ask-anything engine** (`cc-query.js`): lists, counts, totals, averages, top-N, breakdowns over students, staff, classes, payments, expenses, attendance, enquiries, messages; follow-ups ("only girls", "with parent phone numbers").
- **Examinations workspace** (`cc-exams.js`, `cc-exams-ui.js`): the `academics:exams` page body replaced with the kit's `ExaminationsPage` — six tabs, unified score grid with live totals, review queue, results/broadsheet, publish & report cards, set-up.
- **New collections**: `classes` (grades × sections with real subjects and class teachers), `staff` (employee profiles), `exam_settings`/`exam_schemes`/`exam_sheets`/`exam_results` (one JSON table `cc13_exam`, per school).
- **AI agent** (Stage 8): the route `/api/v1/cc13/agent` keeps the key server-side (`ZAI_API_KEY`); without a key it answers 503 honestly and the built-in planner handles multi-part requests offline.
- **MCP** (Stage 9): `scripts/t92/mcp_launcher.mjs` — the Master Build's own launcher pattern over real data.

## 2. The class-id convention

The kit expects `classes` ids like `8-B` with `grade: "8"`. The app's grades table maps `Grade 8` → id 10; the adapter converts once (`gradeOf`) for classes, students, invoices, attendance, the pupil index and teacher classIds. Bright Heritage's Studio classes keep their own keys.

## 3. Verification (final numbers)

| Check | Result |
|---|---|
| Kit's own tests (`node --test`) | **22 pass, 0 fail** |
| Kit byte-identity vs the zip | **31 of 31 files identical** |
| Live acceptance on real data (`scripts/t92/live_acceptance14.mjs`) | **7/7** |
| MCP over real data (`scripts/t92/mcp_check.mjs`) | **6/6** (7 tools; the screenshot question → 53 students; a write is a plan that waits; cancel clean) |
| Full regression (20 suites) | **all exit 0, 0 FAIL** |
| `tsc` | **877 errors — the pre-existing baseline** (no new errors; the 2 introduced were fixed with a single cast on the untyped kit wrapper) |
| Browser (headless) | The screenshot question answers **53 students · 26 boys, 27 girls** with roll/admission numbers and parent phones; "only girls" → 27; `enter marks for 8-B mathematics` → the sheet card; **Open score sheet** → the Examinations page on Grade 8-B · Mathematics with the CBSE parts (PT /10 · NB /5 · SE /5 · Exam /80), 53 students; a typed mark 72 lands in the exam cell. Captures: `download/task92-evidence/shots/`. |

## 4. Honest limits

- **Voice** is untested (headless browser), as in every previous edition.
- **The GLM agent key is not configured** on this sandbox — the route answers 503 with a clear message; the built-in planner (offline) covers multi-part requests and is the path the kit's own A03 test verifies. Set `ZAI_API_KEY` on the server to turn the badge from "Rules engine" to "Agent · GLM".
- **The authorization matrix was extended** (ALLOW gains classes/staff/users-list/exam_*/rc_configs-list verbs, mirroring the kit's own model read out by `scripts/t92/kit_roles14.mjs`) but **the browser-bypass attack test (scripts/t91 style) was NOT re-run for the new collections** — the refusals were spot-checked per-gate in-process. Recommend running it before production.
- The Stage-10 list was verified in the browser only for rows 1–2, 6 (partial) — the full 20-row typed walk-through is in the kit's own 22 tests plus the 7/7 live acceptance.
- Package/build/platform-sim **not yet re-run** for Edition 14 (regression + tsc were); the deploy fixes from Edition 13 (57 MB package, `LEARNX_API_PORT`) are unchanged and still in place.

## 5. How to re-run

```
node --test src/learnx-cc/test/cc.test.mjs src/learnx-cc/test/agent.test.mjs   # 22 pass
bun  scripts/t92/live_acceptance14.mjs                                        # 7/7
node scripts/t92/mcp_check.mjs                                                # 6/6
node scripts/t92/kit_roles14.mjs                                              # the kit's permission model
bash scripts/run_full_regression_t90.sh                                       # 20 suites
npx tsc --noEmit -p tsconfig.json                                             # 877 (baseline)
```
