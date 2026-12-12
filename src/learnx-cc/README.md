# LearnX AI Command Centre — drop-in package (Edition 14)

**Ask anything. Get it done.** Type or say one word or a whole sentence — `summary`, `i want list of students of grade 8th section B`, `who owes fees in 8-B`, `enter marks for 8-B maths`, `close term for 8-B`. The Command Centre answers from the school's own records, asks for anything missing, shows a **preview**, waits for **approval**, then saves, **verifies** and records **proof**.

New in Edition 14
- **Ask anything** (`cc-query.js`): any list, count, total, average, top-N or breakdown over students, staff, classes, payments, expenses, attendance, enquiries and messages — with follow-ups (“only girls”, “with parent phone numbers”, “by grade”).
- **Examinations** (`cc-exams.js`, `cc-exams-ui.js`): board templates (CBSE, ICSE, State board, Cambridge, Nigeria CA1/CA2/Exam, Assignment/Test/Exam), marking schemes and grading; one **unified score sheet** per class and subject with live totals and grades; ABS/EX; comments; Excel download/import; Draft → Submitted → Approved/Returned with history; general sheet (traits, days present from the register, comments); review queue; readiness checks; results, positions and promotion; broadsheet with subject insights; publish with holds and scheduling; report cards as a print pack or ZIP.
- **AI agent** (`cc-agent.js`, `cc-agent-server.js`): long or multi-part requests are planned by Z.ai GLM (or any OpenAI-compatible model, or Anthropic) using only the Command Centre's tools; writes still wait for a person's approval. Works without a key (built-in planner).
- **MCP server** (`cc-mcp.js`): the same Command Centre for Claude, ChatGPT/Codex, Cursor, VS Code or your own agents — stdio and Streamable HTTP.

Files: `index.html` (demo: India CBSE school and Nigerian school, role switcher) · `src/` (no libraries) · `test/` (`node --test test/cc.test.mjs test/agent.test.mjs`; browser: `test/ui.e2e.mjs` with Playwright).
Install in LearnX: follow **LearnX_AI_Command_Centre_Master_Build.md** stage by stage. All demo data is fictional.
