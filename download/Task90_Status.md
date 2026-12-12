# Task 90 — Edition 12: final state (2 Dec 2026)

**Complete, merged and re-verified.** `main` carries the merge of 30 Nov (`0a21bf0`) and the paperwork
of 2 Dec; the task branch `task-90-edition-12` is fully merged. This note replaces the running to-do
list of the earlier sessions — nothing on that list is open.

## What the re-verification on `main` closed (2 Dec)

| Finding | Cause | Fix |
|---|---|---|
| The Nigeria overview opened on "Session 2027/2028 · First Term — – —" | `routes/commandCentre13.js`: `currentSession()` took the last session by name (the kit's own rule). A later session with no dated term — `2027/2028`, left behind by `t77`'s `/rc/school-setup` call — became "current" | **Product.** The session whose term contains today's date, else the latest session with a dated term, else the last by name. The same function is the default for a new class arm's session and for an undated term request. Probe `scripts/t90/current_session_probe.py` 2/2 |
| `t83` X05b: day book ₹108,600 ≠ SQL ₹122,930 | `scripts/t83/smoke.py`: the "truth" window ran to `date('now')`; in December it swept in the suites' own December-dated receipts | **Test only.** The window is the month the report covers |

Both were reproduced first, fixed, and then the whole verification was repeated on the final code.

## Evidence for the final code (all on `main`, 2 Dec)

- Full regression, 20 suites, every exit code 0, 868 PASS / 0 FAIL — `download/task90-evidence/full_regression_task90_main.log`
- Closing checks ALL GREEN: golden 26/26 · MCP 12.0.0 · cc7 11/11 · N-suite 79/79 · current-session probe 2/2 — `download/task90-evidence/final_checks_main.log`
- `tsc` 877 errors, the count before Task 90; 0 in the new files — `download/task90-evidence/tsc_main_2dec.txt`
- `npm run build` EXIT 0 — `download/task90-evidence/build_main_2dec.log`
- Browser: both screens as the head teacher, 0 page and console errors, 390 px each — `download/task90-evidence/shots/main-2dec-*.png`

The document to read first: `download/Command_Centre_Readiness_Report_Edition12.md`
(§3 fixes 1–17, §4 honest limits, §5 verification).

## Not touched on purpose

- 14 pre-existing type errors on lines Edition 12 did not change: `academics-hub.tsx` (11) and
  `views/academics.tsx` (3). They are outside the Edition 12 PDF.
- `db/school.db` grew from 42.5 MB to 56.9 MB today through three regression runs (proof and log
  rows written by the suites). Not vacuumed, not reseeded.

## How to re-run the checks

```bash
bash scripts/t90/restart_api.sh              # after any backend edit
bash scripts/run_full_regression_t90.sh       # 20 suites, about 10 minutes → scripts/full_regression_task90.log
python3 -I scripts/t90/final_checks_main.py   # golden · MCP · cc7 · N-suite · current session → download/task90-evidence/final_checks_main.log
```

## Gotchas (read before touching this area)

- `bun --hot` does NOT reload route modules — always `bash scripts/t90/restart_api.sh` after backend
  edits before probing.
- This app tree (`school/app.tsx` → `school/app-shell.tsx`) has NO QueryClientProvider — use `useApi`
  from `@/components/school/shared`, never `@tanstack/react-query` in these views.
- Frontend `api()` prefixes `/api` to every path — Express routes must exist under `/api/...`
  (hence the cc8 alias mount).
- The MCP endpoint `/api/v1/mcp` REQUIRES the `Mcp-Session-Id` header from `initialize` — a bare
  POST gets 400 / −32600.
- React inputs in tests: use `agent-browser fill` (native setter), not `.value=` assignment.
- The Academics hub that actually renders is `views/academics.tsx` (`H`/AcademicsHub), not
  `academics/academics-hub.tsx`.
- `download/*.log` is gitignored — `git add -f` to keep logs as evidence.
- A test's "truth" window must be the period the report covers, never `date('now')`: the suite that
  passes in November fails in December (t83 X05b).
- A regression run leaves session `2027/2028` with one date-less term behind (t77 →
  `/rc/school-setup`); the Edition 12 code has to stay correct with it present — that is what
  `current_session_probe.py` guards.
- At a 390 px viewport the sidebar is a drawer: navigate at desktop width, then shrink the viewport.
- `tsconfig.json` includes `**/*.ts(x)`: a folder added to the repo root can change the type check.
  `kit-v12/` holds no `.ts`/`.tsx` file, so it does not.
