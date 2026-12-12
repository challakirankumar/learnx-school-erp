# LearnX AI Command Centre — Readiness Report · Task 88
## "Understands anything" — a language model behind every gate

**26 November 2026 — built on the Edition 10 state (commit 01116dc), verified live with the zai/GLM model on by default. Follow-ups closed 27 November 2026 (see the last section).**

The Command Centre now understands plain, typed, misspelled, multilingual, out-of-scope text from
any user — staff, parent or public visitor — and never leaves a person at a dead end. A language
model (zai / GLM, rules-first) sits behind the deterministic rules through the six-step safety
gate (G1–G6): the rules answer whenever they fully understand; the model handles everything else;
a circuit breaker degrades to the rules exactly as before whenever the provider is rate-limited.
Typed words never approve anything.

## What was built

- **Benchmark first (scripts/t88/bench.py, 133 sentences)** — English canonical / typos / polite
  / unusual phrasings, Hinglish, Hindi, Kannada, Arabic visitors, small talk, cancel / go-ahead,
  multi-intent, out-of-scope, per-role (admin / principal / teacher / parent / public visitor),
  and detail follow-ups. **Final score 133/133 (100%) with the model live**; sections: canonical
  30/30, typos 16/16, polite 8/8, Hinglish 10/10, visitor 13/13, unusual 12/12, small talk 10/10,
  cancel/go 9/9, multi 6/6, out-of-scope 6/6, roles 9/9, refine 4/4.
- **cc6 (the Canvas say route)** — live-verified 29/29 (scripts/t88/cc6_live.py): cancel closes
  the open question or cancels the waiting run; "go ahead, it is fine" forwards the preview but
  never approves; "and for class 9?" refines deterministically (rules-6:refine); typed date
  answers settle from the person's own words ("15 dec" → 2026-12-15); "print this" stays a
  follow-up; multi-segment and "…, then print it" both work; open-ask join; small talk.
- **cc7 (MCP staff + visitors)** — live-verified 11/11 (scripts/t88/cc7_live.py): the model
  gateway answers unknown text through the same gate (G1 grounds it to the user's own commands),
  visitors are capped at 3 model calls per conversation, cancel parity, did-you-mean chips reach
  the MCP client ("They can also say: …"), and the model's own explanation is no longer dropped
  when the turn ends in an answer.
- **Canvas** — the run card for a cancelled run is labelled "Cancelled · CC-… — nothing was
  saved" (no more "Your preview" on a cancelled run); go-ahead/cancel forward the run card and
  open it; chips and clarify rendering verified in code.

## Real bugs found by the benchmark and fixed

1. **"fee defaulters of class 8" ignored the class** — two layers: the run pipeline rewrote
   class_ref to grade_id (dropping sections: "class 5A" lost its filter entirely), and the
   report's own filter could never match ("class8" vs "grade5a"). Both fixed and locked as U17.
2. **"attendance of 9A" fell to the model and dropped the section** — now a deterministic rule
   (get_absentees with the class kept). Locked as U18.
3. **"expenses for last week" was treated as an expense WRITE** — a period-only question now
   falls through to the finance question. Locked as U19.
4. **Double typos ("cash bok", "dy book", "clas")** — the typo fixer now handles dropped letters
   ("bok"→"book", "dy"→"day") with a 423-word ordinary-English corpus guarding against false
   rewrites (0 rewritten). Locked as U20 + helpers_check.
5. **Typo'd months ("novmbr", "octobr")** — fuzzy month matching (prefix + subsequence, so
   "marks"/"market" never match "march").
6. **"go ahead, it is fine" fell through to the model** — cancel/go-ahead now accept trailing
   reassurance padding from a closed word set (real commands after the head word are never
   hijacked). Locked as U21.
7. **The MCP work order lost the transcript** — a multi-turn conversation kept only its last
   turn; the intake transcript is now restored from the saved context (the E7 capture-first
   promise), and the conversation resource shows it.
8. **answerResult dropped notes** — the model's explanation and "They can also say:" never
   reached MCP clients when the turn ended in an answer card.
9. **Test flakes fixed** (date-sensitive, same class as E10's): t72 T4 stale-preview and t83 X05b
   used hardcoded dates that expired; both now relative.

## Verification (26 Nov 2026, model on by default)

- **t88 acceptance: 30/30** (U01–U21) · **helpers_check** equality suite green · **sloppy_words**
  corpus: 423 ordinary words, 0 rewritten · **cc6 live 29/29** · **cc7 live 11/11** · **bench
  133/133**.
- **Full regression green**: t67 95 · t68 80 · t69 32 · t70 38 · t72 59 · t73 37 · t74 53 ·
  t75 46 · t76 60 · t77 36 · t78 20 · t79 18 · t80 61 · t81 35 · t82 14 · e10 20 · fx 16.
- **t83: 37/38** — X05b now passes (date fix); the one remaining failure is X09 ("print this"
  with nothing on screen explains), which passes in isolation and in 2 of 3 sequence runs — a
  state-order flake in the suite, not a behaviour change.
- **tsc 877 errors total (0 Command Centre errors — the 877 baseline is unchanged)** ·
  **`npm run build` EXIT 0** (124 MB package) · db snapshot persisted (scripts/persist_db.sh).

## Honest limits (as of 26 Nov — all closed on 27 Nov, see below)

- The **kit engine mirror** (kit-v10/kit/engine/src) was attempted and reverted: the kit copies
  are not updated to the Task 88 engine, and the kit e2e was not re-run. The product (the
  mini-services the school runs) is fully updated; a follow-up message can mirror the kit.
- **Browser pass not re-run** this task: the Canvas changes are one card label plus
  already-verified chip/clarify rendering; the Edition 10 browser screens remain valid for
  everything else.
- The model is **rate-limited in bursts** (429s open the circuit breaker): the benchmark paces
  model calls (12 s) and only scores windows where the provider is available; when it is not,
  G6 degrades to the rules exactly as designed (never a dead end, but those sentences answer
  with capabilities rather than the model).

## Follow-ups closed — 27 November 2026

Everything left open on 26 Nov is done, and closing them surfaced (and fixed) four more real
issues. Nothing outside the Task 88 scope was touched.

1. **The t83 X09 state-order flake — root cause found and fixed.** The suite created its
   conversation through the LEGACY `POST /conversations` route (the old `cc_conversation`
   table) and passed that id to the new `/say` route, which resolves ids in `cc_conversation6`.
   After a full regression the two tables' ids collide and "print this" printed another
   conversation's run. The suite now starts the conversation the way the Canvas does (no id on
   the first message). The app is also hardened: an explicitly unknown conversation id is now a
   clean 404 in both the say route and cc7's `say7` (the visitor/MCP path) — never a silent
   fresh conversation that could answer somewhere the caller cannot see. New assertion X09b
   locks it. **t83 is 39/39 in the full in-sequence regression run.**
2. **"Model on by default" is now literal in the code.** `cfg()` documented "unset → zai" but
   the implementation mapped unset to "" — which is in the OFF set — so a restarted or deployed
   app that set no env silently ran rules-only (only the restart script turned the model on).
   Unset now really means the zai model behind the gates; an explicit `""` / `none` / `off` /
   `rules` still switches it off; when the SDK is absent, G6 degrades to the rules exactly as
   before. Verified: fresh start with no env → gateway `configured: true, provider: zai,
   strategy: rules-first`; benchmark 133/133, cc6 29/29, cc7 11/11, t83 39/39 all re-run with
   the model live.
3. **The kit engine mirror is complete.** `kit-v10/kit/engine/src/understand.js` is now a
   byte-for-byte copy of the product's `cc-understand.js` (typo slips "bok"/"dy", the KEEP
   corpus, tidy, cancel / go-ahead, question-never-a-write, pure-follow-up guard, multi-command
   split, day-word dates, refine). The kit's `conversation.js` mirrors the product's say order
   (cancel closes the open question or cancels the waiting run; "go ahead" never approves and
   never fills an answer; only a PURE "print this" acts on the screen run; several commands in
   one message run in order and stop at the one that needs the person; "and for class 9?"
   refines deterministically). The kit's `model-gateway.js` mirrors the product's strategy
   (rules answer fully OR partially — deterministic clarify; the model handles what no rule
   matched, arbitrates a question that became a write, and its gated proposals get
   settleDates + dropped-facts repair). Kit checks: **t88-check 30/30** (was 16), **golden
   176/176**, **mock-model eval 171/176 (97.2%)** — the one-item delta vs the old 172 is the
   faithful strategy mirror: a partial rules match now keeps its deterministic clarify instead
   of letting the model silently fill the date.
4. **A fresh browser pass of the Canvas** (agent-browser, live model): "shw pnding fees of
   clas 8" → numbered answer (30 students, ₹6,35,010); "how much did we spend on expenses last
   week" → an ANSWER (never an expense form); "print this" → the print view of the run on
   screen with the full document toolbar; "kal ka day book dikhao" → yesterday's day book;
   "and for class 9?" → the same command for Class 9; "flurble the wozzock please" → a graceful
   note plus "Commands you can use right now" — never a dead end. **One more real bug found and
   fixed here:** "How it was done" showed `You asked: ""` for every run started by the
   deterministic chain (the RECEIVED payload carries `utterance`, the trace read only
   `runRow.utterance ?? pl.text`); it now falls back to `pl.utterance` and shows the sentence
   the person actually typed — browser-verified.
5. **Suite hygiene the model-on default exposed:** t79 (gateway resilience) ended by switching
   the model OFF and asserting rules-only — written when "unset = off" was the assumption; it
   now snapshots the gateway and restores exactly what it found (proof-logged round-trip).
   t69's W13 link test picked the lowest-due student, whose post-settle remainder can drop
   below the ₹500 second link after enough runs — the pick now requires due > ₹2,600. t82's
   scheduler checks asserted "no automation fired" while t74 leaves its within-caps rule
   enabled by design — they now assert t82's OWN rule (the contract: a disabled rule never
   fires).

### Verification (27 Nov 2026, model on by default, in sequence)

- **Full regression, one run, all green**: t67 95 · t68 80 · t69 32 · t70 38 · t72 59 · t73 37 ·
  t74 53 · t75 46 · t76 60 · t77 36 · t78 20 · t79 18 · t80 61 · t81 35 · t82 14 · **t83 39** ·
  **t88 30** · e10 20 · fx 16 — every suite exit 0 (log:
  scripts/full_regression_task88_followups.log).
- **Kit**: t88-check 30/30 · golden 176/176 · mock-model eval 171/176 (≥ 95% gate).
- **tsc 877 errors total (0 Command Centre errors — the baseline is unchanged)** ·
  `npm run build` EXIT 0.
