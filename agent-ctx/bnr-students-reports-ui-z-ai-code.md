# BNR Students & Reports UI — Work Record

Task ID: bnr-students-reports-ui · Agent: Z.ai Code (fullstack) · Date: 2026-11-06

> NOTE: `/agent-ctx` at filesystem root is not writable by the sandbox user (`sudo` needs a
> password). Work record written to `agent-ctx/` inside the project instead — same content,
> same naming convention (`{task id}-{agent name}.md`).

## Context for later agents
- The LearnX ERP frontend lives in `src/components/school/**` (single-route SPA, App Router,
  `ModuleRouter` in `app.tsx`). Backend: Express on :3001 (READ-ONLY for this task — never
  write/restart). Public verify pages live in `src/app/verify/*` and fetch relative URLs that
  the Next catch-all proxy (`src/app/api/[...path]/route.ts`) forwards to :3001.
- Login used for verification: `admin@silveroak.edu.in` / `demo123` (School Admin — has
  identifier-reveal rights; `can_reveal: true`).

## Files in scope (final state)
1. **`src/components/school/bnr-students.tsx`** (created, ~880 lines) — exports:
   - `downloadCsv(filename, rows)` — BOM + Excel-safe escaping (shared with the directory).
   - `BnrStudentDashboard({ academicYearId? })` — route `students:dashboard`.
   - `StudentAdmissionSection({ id, st, ex })` — Student 360 additive section (`#s360-admission`).
   - `StudentCertificatesSection({ id, st })` — Student 360 additive section (`#s360-certificates`).
2. **`src/components/school/views/students.tsx`** (edited, additive only — verified via `git diff`):
   - `StudentsHub`: new first card "Student Dashboard" → `navigate("students","dashboard")`.
   - `StudentDirectory({ initial? })`: route-param presets (grade_id, status as exact server
     filters; section_id as an honest this-page client-side chip — the directory API has no
     section param), removable `AppliedFilterChip`s, "Export page (CSV)" button (visible columns,
     current page). Legacy exports `Directory`/`StudentProfile` preserved.
   - `Student360`: anchor `TabBar` (Overview | Admission & IDs | Fees | Services & Documents |
     Certificates & Activity) under the hero — clicks `scrollIntoView` to `#s360-overview`,
     `#s360-admission`, the "Fees & Billing History" / "Documents" panels (found by h2 title),
     `#s360-certificates`. Existing JSX untouched except id-wrappers around the summary metrics
     (`s360-overview`) and lower panels (`s360-lower`); BNR sections appended after `StudentEcaSection`.
3. **`src/components/school/views/modules-extra.tsx`** — `ReportsHub` first card
   "Finance & Fee Reports" → `n("finance","reports")` (+ `IndianRupee` icon import).
4. **`src/components/school/app.tsx`** — one lazy import (`BnrStudentDashboard`) + one case
   `students:dashboard` (+ passes `academic_year_id` param); `students:directory` now passes
   `initial={params}` to `Directory`. (Other diffs in this file — bnr-finance views,
   admissions:manual enquiryId, finance:fee params — belong to parallel tasks, untouched.)
5. **`src/app/verify/receipt/[token]/page.tsx`** + **`src/app/verify/certificate/[token]/page.tsx`**
   (created) — public client pages mirroring `verify/voucher/[token]`: centered card, plain
   `fetch`, loading / invalid-code states, status badges (VALID green · REVISED/amber ·
   CANCELLED/red · certificate: VALID/REVOKED), masked facts only.

## Drill-down filter approach (verified against live API)
- Matrix counts come from `GET /api/bnr/students/dashboard` (AY 2026-27: total 2511,
  existing 2503, new 8, dropouts 15; dropouts = status IN Transferred/Withdrawn/TC Issued —
  confirmed in `mini-services/api/routes/bnrAdmissions.js`).
- Drill-down lists use **`GET /api/students?grade_id=&section_id=&status=&page=&limit=`**
  (NOT `/api/students/directory`): the plain students endpoint returns `admission_no`,
  `guardian`, `guardian_phone` per row AND supports exact `section_id` filtering, which the
  directory endpoint does not. Verified: grade 5-A actives 53/53, KG1-A Transferred 15/15 —
  list counts equal the matrix numbers.
  - **Total** → `status=Active` (+ Pager, 50/page). **Dropout** → merge of Transferred +
    Withdrawn + TC Issued (Withdrawn/TC = 0 today) with an honest "beyond first N rows" banner
    if ever truncated. **New** → actives per section probed via
    `GET /api/bnr/students/:id/admission` (admission_date inside the AY window), newest-roll-first
    with early exit — verified live: finds exactly 5/5 in Grade 5-A and 8/8 school-wide.
  - **Existing** → the list APIs expose no admission-date filter, so the modal shows the exact
    per-grade split (Active − New) + "Open active list" per grade, with an explanatory banner.
- "Open in Student Directory" (Total drill) navigates with `{grade_id, section_id, status}`.

## API mismatches found (reported, worked around honestly)
- **QR renderer**: `GET /api/finance/v2/qr?text=` is NOT a general QR service — backend regex
  only allows finance report/payout-advice verify URLs, `/admission-form/{hex}` links and
  `upi://` (returns 400 "QR rendering is limited to document verification links" for
  `/verify/certificate/...`). No QR lib exists in package.json. → Certificate prints carry the
  verification URL as styled text instead of a broken <img>. Receipt QRs printed by the
  finance module use the same text approach (bnr-finance.tsx).
- `/api/students/directory` has NO `section_id` param (task contract confirmed) — hence the
  `/api/students` endpoint above and the this-page section chip in the directory.
- Certificates list rows DO include `student_id` (not in the contract) — "Recently issued"
  searches `?q={first name}` then filters exactly by `student_id` client-side.

## Verification performed
- Scoped `bunx tsc --noEmit | rg "bnr-students|views/students|modules-extra|verify/receipt|verify/certificate"` → EMPTY.
- `bun run lint` scoped to the same files → clean (repo has 392 pre-existing errors elsewhere).
- Browser smoke test (agent-browser, headless): login → Students hub card → dashboard (KPIs +
  tooltips + matrix) → New-admissions drill (8/8 exact, chip "Admitted in AY 2026-27 · dates")
  → Existing modal (per-grade split) → Dropouts drill KG1-A (15/15) → profile row click →
  anchor tabs → Admission & Application panel (live APP-2026-0217 data) → Identifiers masked
  (PEN/AADHAAR/APAAR/SACSID "XXXX…") → Reveal/Hide (audited GET ?reveal=1) → Reprint
  (DocPreview: serial, merge fields, verify URL) → Print Application Form (full field grid,
  identifiers ALWAYS masked even after an on-screen reveal, declaration, 3 signature slots,
  DocFooter) → "Open in Student Directory" (chips KG 1 / Section A (this page) / Status: Active,
  removable, honest note, 15-on-this-page count) → Export page (CSV) click OK → Reports hub
  "Finance & Fee Reports" → Report Centre. Public pages: /verify/certificate/{valid} (VALID),
  /verify/receipt/{valid} (VALID, revision, ₹ 14.00), invalid token → "Could not verify".
  Zero browser console errors throughout. Screenshots: /tmp/cert-preview.png, /tmp/app-form-preview.png.
- Dev server: app serves 200 on :3000; dev.log tail shows only a pre-existing EADDRINUSE from a
  redundant second boot attempt (first instance holds :3000 — not caused by this task; services
  untouched per read-only rule).

## Gotchas for future agents
- Tool-output rendering eats `[m` sequences (e.g. `const [mode, setMode]` displays as
  `const ode, setMode]`) — the file is fine; verify with `od -c` before "fixing" it.
- The `Modal`/`DocPreview` overlays portal to body; agent-browser `find text` can hit stale
  refs after screenshots — prefer `snapshot -i` refs, Escape to dismiss overlays.
