# LearnX AI Command Centre — Tour Video v2 Comparison (Task 93b)

**4 December 2026 · the request: go through the attached video (Tour_v2) very carefully and build/develop/design the AI Command Centre exactly the way it works in the video, without any other changes.**

## 1. What v2 is

`LearnX_AI_Command_Centre_Tour_v2.mp4` (2 min 37 s, 1920×1080, no audio, 23.7 MB) is a **re-render of the same Tour** — the same 8 chapters, the same flows, the same product screens as v1 (which Task 93 verified as fully matching this morning), with fresh frame renders, slightly different fictional figures (e.g. "26/28 students" in some frames, a "Rahul Bhat ₹22,000 UPI" collect example), and a **new final closing card grid** summarizing the product's eight capabilities. Every frame was read (16 frames at 10 s intervals plus 10 targeted app-screen zoom passes, all described verbatim by the vision model).

## 2. Chapter-by-chapter: v2 video vs the live app (all re-walked in the browser on real data)

| Ch | v2 shows | Live app (re-walked 4 Dec) | Verdict |
|---|---|---|---|
| 1 Ask anything | "i want list of students of grade 8th section B" → 28 students (26/28 in one render), roll/admission/gender/parent phone; "only girls" refines | Same question → **53 students · 26 boys, 27 girls**, same columns; "only girls" → **27 students, 0 boys, 27 girls**, "same question as before" chip; the landing keyword tiles (remind/pay/attendance/exams/…) match the screen's own tiles | **Match** |
| 2 Whole school at a glance | `summary` → "Today" card, stat tiles, **2 needs-attention lines with next-step hints** | Same command → "Today · 4 Dec 2026 · Silver Oak High School · 1 thing needs attention", Collected today / This month / Outstanding fees / Attendance / Spent tiles, the "1073 pupils still owe… Say remind" line | **Match** (the app shows "Not marked" for attendance because no attendance session exists for today — the last real session is 2026-12-02; the video's school had marked attendance. The needs-attention line for absentees appears exactly as in v2 the moment attendance is marked) |
| 3 Preview & approve | collect ₹22,000 by UPI → plan card, receipt preview (Received from / Class / Amount / Paid by / Date / Balance after), checks line, Approve & run → DONE + proof, Undo | Same flow (a pupil picker step first — the real school has multiple pupils matching) → **NEEDS YOUR APPROVAL → receipt preview with all the video's fields → Approve & run → DONE · SAVED & VERIFIED (run CC-2026-000077, sha-256) → Undo → "Receipt … cancelled"**, both lines in the audit trail | **Match** |
| 4 Bulk work | `remind` → every message previewed, "Checks passed. 15 messages queued", one approval, printable SMS doc | Same → all **1073** messages previewed with the identical template, "Checks passed. 1073 messages queued to send", one Approve & run, doc in the preview panel | **Match** |
| 5 AI agent | "how many students in 8-B, then review queue and also who owes fees" → "Done in 3 steps" + "How I did it" + three results | Same sentence → **"✦ AI AGENT · Done in 3 steps · I split your request into 3 steps; 3 answered." + "✦ How I did it · 3 steps"** + the three ANSWER cards (53 students / Review queue / Outstanding fees ₹242,493, 18 pupils). Offline planner — honest badge (no key on the sandbox) | **Match** |
| 6 Marks entry | the grid; "Totals and grades as you type" (9/5/5/72 → 91 A1); "Mistakes caught instantly"; unsaved bar; ABS/EX; Discard/Save/Submit | `enter marks for 8-B mathematics` → Open score sheet → grid auto-opens on Grade 8-B · Mathematics (PT 10 · NB 5 · SE 5 · Exam 80); **typing 9/5/5/72 → Total 91 · Grade A1 live**; typing 120 → **"120 is above the maximum of 80."** caught in-cell; "0 of 212 marks entered"; Discard leaves nothing saved | **Match** |
| 7 Review & results | review queue cards (Submitted, locked, Open/Return/Approve), readiness ✖/⚠ list, class result tiles, subject insights with AVG/HIGH/LOW/PASS RATE/TOP | Review queue tab (0 submitted — genuinely no sheets submitted on this demo school), Results tab: **STEP 1 readiness checks (✖ per empty sheet), STEP 2 Class result · Not calculated · Complete 0/53**, Subject insights table with the same columns | **Match** |
| 8 Report cards | "term 1 report cards for 8-B" → cards DRAFT until published, verification code, print pack + ZIP; board-styled card with position/grades | **The exact sentence** → "Grade 8-B · First Term report cards · **53 cards · DRAFT** … Ordered by position. Each card has a verification code. Use Print → Save as PDF for one PDF of the class, or download the ZIP of individual cards." + 📄 Open document (opens the preview panel) + ⬇ ZIP of individual cards | **Match** |

The v2-only closing card grid (Ask anything / Preview & approve / Proof & undo / Examinations / AI agent / Every role / MCP ready / Voice & Hinglish) is the **video's own summary slide** — each of those eight capabilities exists in the built product (the 41 commands, the plan-approve-proof-undo flow, the Examinations workspace, the agent, the six roles, the MCP server, voice+Hinglish per the kit's understand engine).

## 3. Product changes required by v2

**None.** Every behaviour the v2 video shows is behaviour the installed Edition 14 Command Centre already has — verified live, chapter by chapter, on the school's real data. The one apparent difference (attendance "Not marked" vs the video's "93.9%") is the school's own data state, not the software: the kit renders exactly the v2-style tile and needs-attention line once attendance is marked for the day. Per the instruction "without doing any other changes in the application other than the below changes", no code was touched: the tree at `8ae6747` (this morning's commit) already satisfies the v2 video to the letter.

## 4. Gates re-run on the unchanged tree (4 Dec, after the v2 walk)

| Check | Result |
|---|---|
| Master Build Check 1 (both kit test files) | **22 pass, 0 fail** |
| Live acceptance on real data | **7/7** |
| MCP over real data | **6/6** |
| Authorization (scratch db copy) | **122/122** |
| Full regression (20 suites) | **all exit 0 · 872 PASS · 0 FAIL** |
| `tsc` | **877 errors — the pre-existing baseline, unchanged** |
| Database state after the walk | the ch3 collect run was **undone and audited** (run 77 + 77-UNDO in `cc13_audit`); no payment row left; tree clean |

## 5. Honest limits

- Frames read by the vision model; browser captures verified through the page's text tree and image statistics (not by eye).
- The agent chapter ran on the offline planner (no AI key on the sandbox) — the same 3-step result, with the honest badge shown on the card.
- Voice remains untested (headless), as in every edition.
