# LearnX AI Command Centre — Developer Kit (Edition 12.0)

**New in Edition 12 — Academics → Nigerian schools (Africa), and a fuller MCP server.**
- **Academics section** (`web/academics.js`, sidebar *Academics → Nigeria · results & report cards*) for schools running
  Early Childhood (Creche, Nursery, KG), Primary 1–6, JSS 1–3 and SSS 1–3 with three terms a session:
  - *Overview*: the four stages, the session's three terms with the report card options for each, what to do next;
  - *School structure*: levels, classes and arms (pupils, class teacher, format); **add an arm** with its pupils; **term calendar**
    (begins, ends, days school opened, next term begins — printed on every card);
  - *Report card formats*: seven formats, each **previewed with a real pupil**; the three sample cards from the Africa team are
    reproduced exactly (First Term 69.40 / B3, Second Term 75.00 / A1, Third Term cumulative 73.87 / B2); “use for …” and the
    **school's own grading scale** start the same commands as the Canvas;
  - *Show me how*: an 11-step **guided demonstration** that does the real work (structure → class arm → term dates → format →
    configure → scores → ratings and remarks → broadsheet → termly card → cumulative end-of-session cards → publish);
  - Report Card Studio (Edition 8) is one click away for score sheets, remarks, ratings, branding and photos.
- **New commands** (`engine/src/ed12-adapters.js`, `engine/src/ng-structure.js`): `school_structure` (READ), `report_card_formats` (READ),
  `create_class_arm` (EXECUTE, undo while empty), `set_term_calendar` (EXECUTE, checks the dates; allows twice-a-day attendance counts),
  and `configure_report_card` now takes the school's own `bands` (scale `CUSTOM`).
- **The Super Admin reaches both schools**: campuses belong to a school; “All” means the home school for money and writes, while
  results commands (found by class) search every campus the user may see. A BNR accountant, a parent or a BNR teacher sees nothing of Ibadan.
- **MCP server 12.0** (`mcp/src/mcp-server.js`): new tools `learnx_catalog` (what I can do, by area, with sentences) and `learnx_print`
  (A4 report cards for a class or one pupil, the broadsheet, any document with signed PDF/Excel/CSV links, or the work order);
  resources `learnx://academics/structure`, `learnx://academics/formats`, `learnx://academics/formats/{id}/sample`;
  prompts `term_report_cards`, `set_up_class`, `enter_scores`. Typed tools now cover all 70 commands.
- **Demonstration video**: `node e2e/demo-video.mjs` records the whole flow with captions (MP4 in the delivery).
- Tests: 138 engine (+N01–N12) · 9 PostgreSQL · 23 MCP (+M19–M23) + 51 SDK conformance · 65 browser journeys (+Z01–Z07)
  · golden **260/260** through the understanding layer (+26 Nigerian-school sentences), 202/202 rules alone · mock model 256/260.

---

# Edition 11 · what was new

**New in Edition 11 — it understands more, analyses properly, and serves every role.**
- **Understanding layer** (`engine/src/understand.js`) wraps *any* interpreter (rules or an LLM) with the same contract:
  - typos and short forms are fixed (“collction”, “attendence”, “yday”, “amt”) while names, numbers and real words are kept;
  - Hinglish (“aaj kitna collection hua”, “kal ka kharcha kitna tha”) and polite prefixes;
  - **follow-ons** reuse the last answer: “what about last month?”, “same for North campus”, “and yesterday?”;
  - **two things in one message**: “day book for October and download it as Excel”, “collect 16000 from Saanvi Nair by UPI and print the receipt”
    (the print runs by itself after approval), “absent students today, then inform their parents”;
  - **no dead ends**: unclear text gets *Did you mean…* with runnable examples the person is allowed to use;
  - every correction is shown to the person (“read ‘collction’ → collection”). If cleaning makes things worse, the original text is used.
- **Analyst** (`engine/src/analyst.js`, command `analyze`): “ask anything” about the school's numbers.
  - Measures: fee collection, expenses, fee dues, attendance, students, marks, enquiries.
  - By: day, week, month, campus, payment mode, fee head, vendor, class, section, house, gender, transport, subject, student, stage.
  - Questions: total, average, highest/lowest, breakdown, trend, compare (“this month vs last month”, “main vs north”), and **why**
    (which campus, mode or class explains the change; per-day effect).
  - Every analysis returns a one-sentence summary, insights, a chart, KPI tiles and a filed document (PDF/Excel) — figures add up to the ledgers.
  - Permissions per measure: a teacher cannot analyse money; parents do not get the Analyst.
- **Parents and teachers** (`engine/src/ed11-adapters.js`):
  - `my_child_overview` — “how is my child doing”: attendance, fees due, last exam, next exam, today, transport, with advice. Own children only.
  - `child_fee_statement` — a FEE STATEMENT document with payments, balance and amount in words.
  - `request_child_leave` — “Aarav will be absent tomorrow due to fever” → a letter to the class teacher, approved by the parent, numbered LN/….
  - `my_class_today` — the class teacher's day: attendance, leave notes from parents, own periods.
- **Clear conversation design** (`web/chat.js`): every reply reads the same way — kind chip (ANSWER · ANALYSIS · NEEDS YOUR APPROVAL · …),
  an “I understood” strip (with corrections), headline number, one sentence, tiles, chart, insights, a short table, actions and **Next** steps;
  a welcome card by role; numbered steps (“Step 1 of 2”); time stamps; works at 390 px without sideways scrolling.
- MCP: answers carry summary, insights and chart; *Did you mean* becomes `needs_input` (kind `did_you_mean`).
- Model evaluation (`npm run eval:model`) now runs through the understanding layer, exactly like production (`--raw` for the model alone).
- Tests: 126 engine (+U01–U18) · 9 PostgreSQL · 18 MCP (+M17–M18) + 51 SDK conformance · 58 browser journeys (+Y01–Y07)
  · golden **234/234** through the understanding layer (+58 items: typos, Hinglish, steps, follow-ons, parents, teachers), 176/176 raw
  · mock-model evaluation 230/234 (98.3%).

---

# Edition 10 · what was new

**Documents, reports and work that finishes.**
- **Document engine** (`engine/src/docs/`): every answer and every completed piece of work is filed as one structured *document spec*;
  real **PDF** (`pdf.js`), real **Excel .xlsx** (`xlsx.js`, SUM formulas, ₹ lakh format, frozen header, filters, About sheet), CSV and the
  A4 print view (`html.js`) are all rendered from it — so screen, paper and Excel agree to the rupee. Zero dependencies; runs in the browser too.
- **Document Vault** (`docs/vault.js`, `db/migrations/003_documents_and_settings.sql`): numbered documents, FINAL ones immutable in PostgreSQL,
  **signed download links** (HMAC, 24 h) that open in a new tab, on a phone or from email without the API session — the fix for the 401 in the recording.
- **Report catalogue** (`reports.js`, command `run_report`): 15 standard reports (day book, daily/monthly collection, defaulters, dues by class,
  receipts register, expense register, attendance, enquiries, staff leave, library…) for any period said in words.
- **Fee counter** (`record_fee_payment`): numbered fee receipt with amount in words and balance after; undo voids it.
- **Follow-ups** on what is on screen: “print this”, “download it as Excel”, “as pdf”, “share it with …”, “… as excel” in the request itself.
- **Approvals without OTP dependency**: step-up is a Super Admin setting — typed confirmation (default), authenticator code, or SMS OTP that
  falls back to confirmation when SMS is not connected. Work is never blocked by an OTP that cannot be delivered.
- **Canvas redesign** (`web/workspace.js`): bigger composer, workspace panel (Result/Preview · Data · Files · How it was done) with a
  PDF/Excel/CSV/Print/Share toolbar, 50+ quick actions with mini-forms, Reports gallery, Documents page, **AI Ecosystem** page (live), Settings.
- Tests: 108 engine (+X01–X16) · 9 PostgreSQL (+D09) · 16 MCP + 51 SDK conformance · 51 browser journeys (+X01–X09) · golden 176/176.

---

# Edition 9 kit overview

A working Command Centre with an MCP server and **Report Card Studio** (three-term report cards for Nigerian schools: termly and cumulative): the Command Canvas frontend, the conversation layer and interpreter,
a runnable engine, the MCP server (stdio + Streamable HTTP, both protocol eras), 158 automated tests (100 engine incl. 8 PostgreSQL, 16 MCP, 42 browser) plus 51 conformance checks with the official MCP SDK client, the database schema, the API contract,
command definitions, the full command catalogue, golden sets and the prompts.
It is a **reference**: adapt names to the LearnX codebase, keep the behaviour.

```
kit/
├─ mcp/                    MCP server: src/mcp-server.js (core), src/stdio.js, src/http.js, bin/learnx-mcp.js,
│                          test/ (M01–M16), conformance/ (official SDK client, 51 checks), examples/, README.md
├─ web/                    Command Canvas (vanilla JS, no build): canvas.html + app.js + mcp-console.js + rc-studio.js
│                          (Report Card Studio screen); approve.html
│                          talks to the API over HTTP, or runs the engine in the page ("local" mode = live demo)
├─ engine/                 Zero-dependency Node.js (>= 20) reference engine
│  ├─ src/core.js          errors + envelope, canonical hashing, JSON-Schema subset, clock
│  ├─ src/access.js        Capability Profile, approval policy (Super Admin OTP, dual control), pre-flight
│  ├─ src/resolve.js       scope ("All HQ") + entity resolution by visible names/numbers
│  ├─ src/ledger.js        run state machine, preview versions + patches, hash-chained proof, provenance
│  ├─ src/connectors.js    connector contract tests → Command Health (RED commands are hidden)
│  ├─ src/adapters.js      one adapter per command → existing module services
│  ├─ src/engine.js        orchestration: start, plan, preview, edit, approve, execute, reconcile
│  ├─ src/automations.js   "When … then …" rules with caps + standing approval
│  ├─ src/app.js           route table + dispatch, shared by the server and the browser
│  ├─ src/conversation.js  slot-filling, context ("them"), read-before-write chaining, recovery, edit-by-text
│  ├─ src/interpreter.js   deterministic interpreter + model-gateway adapter (same contract)
│  ├─ src/outputs.js       CSV, Excel (SpreadsheetML, SUM formulas), A4 print view, proof
│  ├─ src/registry.data.js generated from registry/*.json (npm run build:registry)
│  ├─ src/server.js        Node HTTP: API at /api/v1/cc + Canvas at / (slash sub-paths, no colon verbs)
│  ├─ src/modules.js       stand-ins for LearnX Finance / Communication / Transport / Results services
│  ├─ src/reportcards.js   Edition 8: pure calculation (4 term modes, grading, ties, promotion, checks) + A4 card, broadsheet
│  ├─ src/rc-adapters.js   Edition 8: 7 report card commands + the read-only Studio facade (/rc/* routes)
│  ├─ src/ng-fixtures.js   Edition 8: demo school (fictional), KG 1-Gold with the sample cards' scores, JSS 1-A
│  ├─ test/engine.test.js  K01–K20 engine acceptance tests
│  ├─ test/conversation.test.js  K21–K34 conversation tests through the route table
│  ├─ test/reportcards.test.js  R01–R16 report cards (exact reproduction of the 3 sample cards, modes, ties, flows, MCP)
│  ├─ e2e/canvas.e2e.mjs   E01–E16 browser journeys (Playwright), screenshots → e2e/screens/
│  ├─ e2e/reportcards.e2e.mjs  RC01–RC10 Report Card Studio journeys (Head Teacher and class teacher)
│  ├─ scripts/golden.mjs   golden-set scorer (exit 1 below 95%)
│  └─ demo.js              replays the 17 Nov 2026 recording (3 commands that failed) — now working
├─ registry/*.json         21 command definitions (Edition 8 adds 7 report card commands); earlier: (incl. visitor admissions_info + submit_enquiry); (finance, studios, attendance, automation, copilot + 1 deliberately unconnected)
├─ catalogue.json          119 commands across 35 modules/areas (class + example)
├─ db/schema.sql           PostgreSQL 16 schema (25 Command Centre tables + 12 rc_* report card tables, proof trigger, RLS)
├─ api/openapi.yaml        OpenAPI 3.1 (30 paths incl. /rc/*, card protocol, error envelope)
├─ golden/*.jsonl          112 utterances (incl. visitor and report card sets) (EN, HI, Hinglish, KN, AR): finance pilot + held-out set
└─ prompts/interpreter_system_prompt.md   interpreter + edit-interpreter prompts, helper tools
```

## Run
```bash
cd engine
npm start           # Command Canvas + API → http://localhost:8787   (Acting as: admin | principal | priya | rao | parent | nghead | ngteacher)
npm test            # 100 pass (engine, conversation, report cards, operations, model gateway, sign-in; PostgreSQL tests need LEARNX_TEST_DATABASE_URL)
npm run e2e         # 42 browser journeys (needs Playwright + Chromium)
cd ../mcp && npm test && npm run conformance   # MCP: 16 tests + 51 SDK checks
npm run golden      # interpreter vs golden set
node demo.js        # replay of the 17 Nov recording
```
Demo OTPs: School Admin 482910 · Dr. Kavitha Menon 111222 · Priya 246810 · Visitor 777777 · Mrs. Funmilayo Adebayo (Head Teacher, Bright Heritage) 555123 · Mr. Emeka Obi (class teacher, JSS 1-A) 555456 · Mrs. Kemi Adeyemi (parent, Bright Heritage) 555789 · Ms. Deepa Nair (office admin) 112233. MCP demo tokens: demo-admin, demo-principal, demo-priya, demo-rao, demo-parent. Replace `x-demo-user` with the LearnX session in production.

```text
Static-host the demo without a server: publish web/canvas.html with app.js, mcp-console.js, rc-studio.js and engine/src/*.js beside it;
the page falls back to local mode automatically.
```

## Adding a command (Command SDK, ~30 minutes for a READ, ~half a day for a write)
1. `registry/<name>.json` — name, version, module, action_class, connector, permission, scope, input_schema
   (strict), preview {editable, locked, material}, approval, verify, undo, examples (EN/HI/KN/AR).
2. `adapters.js` — `resolve` (visible names → ids), `read` **or** `preview` + `execute` + `verify`,
   calling the module's existing API with the user's own token. Preview must use the module's validate-only call.
3. Connector contract test in `connectors.js` (runs on deploy + hourly; RED hides the command).
4. Tests: happy path, permission refusal, not-found suggestions, stale preview, idempotency.
5. Golden utterances (≥ 10 per command, 4 languages). Enable the command only after its pack passes the gate.

## Contracts you must keep
- READ answers instantly; writes go plan → preview → (OTP or approver) → execute.
- Every run ends in a true state. Nothing stays "Pending". Failures say whether anything was written — checked, not assumed.
- Scope "All HQ" never reaches a module as a campus id. Visible names/numbers are resolved, never raw ids from text.
- Every record, PDF and message created carries provenance: **Generated by LearnX AI Command Centre** + run number.

## Report Card Studio (Edition 8)
- Classes carry a level (Nursery/KG, Primary, JSS, SSS) and an arm. Each class has a versioned set-up: up to 6 components
  with their own maxima, a total cap, a grading scale, a mode per term and promotion rules.
- Term modes: TERM_ONLY · TERM_WITH_PREVIOUS (graded on this term; earlier totals printed) · CUMULATIVE_AVERAGE (each subject =
  mean of the term totals so far) · WEIGHTED (e.g. 30/30/40). Overall % = mean of subject scores; ties share a position.
- Commands: report_card_settings, class_broadsheet, student_result (READ); configure_report_card (APPROVE, Head Teacher, OTP);
  enter_scores (EXECUTE, undo restores); generate_report_cards (EXECUTE, blocked while any score is missing or out of range;
  freezes a numbered batch with verification codes); publish_report_cards (APPROVE, Head Teacher, OTP).
- The Studio screen only reads (/rc/*); every change starts the same command a person could type, speak or ask over MCP.
- The anchor test (R01–R03): the three supplied sample cards are reproduced exactly (694 · 69.40% · B3; 750 · 75.00% · A1;
  cumulative 73.87% · B2 with every subject cumulative and grade).

## Edition 9 · what is new
| Area | What | Where |
|---|---|---|
| Real AI understanding | Model gateway for any OpenAI-compatible endpoint (OpenAI, Azure OpenAI, Z.ai GLM…) or the Anthropic Messages API, behind a 6-step safety gate (allowed tool, strict schema, grounding in the user's words, required fields asked, agreement with the rules, fallback). Strategies: rules-first (default), model-first, shadow. | `src/model-gateway.js`, `test/gateway.test.js` (G01–G13), `scripts/eval-model.mjs`, `scripts/mock-model.mjs` |
| 31 more commands | Attendance, Admissions, Exams, HR & leave, Timetable, Transport, Library, Fees, Student records, Certificates: 58 commands in the registry, each with preview, approval, proof and (where useful) print. | `src/ops-*.js`, `registry/*.json`, `test/operations.test.js` (O01–O14), `e2e/operations.e2e.mjs` |
| Database | Zero-dependency PostgreSQL client (SCRAM-SHA-256, pool, transactions), migrations, every request stored before the reply, restart restores runs, inbox, proof chains and module data; proof table append-only by trigger. | `src/pg.js`, `src/store.js`, `db/migrations/`, `test/db.test.js` (D01–D08) |
| Sign-in | Passwords (scrypt), authenticator-app codes (TOTP) for sign-in and for OTP approvals, HttpOnly sessions with idle timeout, lockout, CSRF header, OAuth 2.1 + PKCE for MCP clients with audience-bound tokens. | `src/auth.js`, `web/login.html`, `test/auth.test.js` (A01–A10), `e2e/signin.e2e.mjs` |
| Report cards finished | Remarks and 1–5 ratings (Studio tab + sentences), logo / signature / pupil photo upload, parent portal, public verification of printed cards. | `src/rc-adapters.js`, `web/rc-studio.js`, `web/verify.html`, R17–R21, RC11–RC15 |

### Run it for a school (production mode)
```bash
export LEARNX_DATABASE_URL=postgres://learnx:<password>@db-host:5432/learnx   # migrations run on start
export LEARNX_AUTH=on
export LEARNX_SECRET_KEY=<32+ random characters>      # encrypts authenticator secrets; keep it in a secrets manager
export LEARNX_PUBLIC_URL=https://cc.yourschool.example # OAuth issuer and MCP resource
export LEARNX_SEED_PASSWORD=<first-time password>      # only to create accounts for directory users the first time
# optional: a model
export LEARNX_MODEL_PROVIDER=openai                     # or anthropic
export LEARNX_MODEL_BASE_URL=https://api.openai.com/v1  # any OpenAI-compatible endpoint, e.g. your GLM gateway
export LEARNX_MODEL_API_KEY=<key>  LEARNX_MODEL_NAME=<model>  LEARNX_MODEL_STRATEGY=rules-first   # or shadow first
npm run start:prod
```
Without these variables the server runs exactly as before (demo mode, in-memory, persona switcher). Before switching a
model to `rules-first` or `model-first`, run `npm run eval:model` with the same variables (go-live bar 95% on the golden
sets) and keep it in `shadow` for a week; the run record and work order say which interpreter understood each request.

Not done in the kit (do in LearnX): user directory and roles come from LearnX (the kit uses fixtures); SMS/WhatsApp
delivery is simulated (outbox); the stand-in module services keep their data as JSON documents (`cc_module_state`),
whereas in LearnX the modules are the existing services and tables; row-level security needs `app.tenant_id` set per
transaction by the platform; the model gateway has been tested against the mock provider here, not a live model.
