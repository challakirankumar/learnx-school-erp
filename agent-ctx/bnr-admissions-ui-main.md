# BNR Admissions UI — LearnX School ERP (frontend only)

Scope: `src/components/school/bnr-admissions.tsx` (new), `views/admissions.tsx`, `views/admissions-manual.tsx`, `app.tsx` (admissions:manual case only). Backend at :3001 untouched; only GET probes were made.

## State on arrival
A prior session had already produced a full working-tree implementation (uncommitted). This session verified it end-to-end against the live API + spec and fixed 6 defects. tsc is clean for all scope files.

## Fixes applied this session
1. **Dead navigation (critical)** — Admit-dialog success "Collect fee" and wizard "Collect fee now →" navigated to `("finance","collect-bnr", …)`, a view key that does NOT exist in app.tsx (would render the fallback). Both now use the spec contract `navigate("finance","fee",{tab:"collect",holder_type,holder_id})`, which app.tsx case `finance:fee` forwards to `FeeManagement params` → collect tab → `BnrCollectDesk routeHolder={type,id}` (verified both holder types live: application 229 + student 1 both return holder summaries).
2. **Convert hand-off contract** — now uses `r.draft?.enquiry_id ?? r.enquiry?.id ?? row.id` and titles the breadcrumb `Application — <student name>` per spec (was `r.enquiry.id` + "New application").
3. **Wizard guardian prefill** — `guardian_name: e.family_name || (e.student_name ? \`${student} (guardian)\` : prev)` (spec: family name + " (guardian)" fallback; enquiries carry no guardian name field).
4. **"Discard prefill"** — converted from a custom bordered button to the shared `Button variant="ghost"` per spec.
5. **Step 6 radio** — removed the permanently-disabled "Send payment link" third option (dead button); now exactly "Collect fee now / Later" per spec.
6. Verified app.tsx `admissions:manual` case passes `enquiryId={params?.enquiry_id ? Number(params.enquiry_id) : undefined}` (the one allowed edit — present at line 178).

## Live API shapes verified (GET, read-only)
- `/api/bnr/enquiries` → {enquiries[…13 rows: id, enquiry_no, student_name, family_name, guardian_phone, grade_id, grade, current_school, enquiry_date, visit_at, source, counsellor, status, remarks, next_followup_on, close_reason, converted_application_id, followups(count)], total, page, limit, counts{all 6}, statuses[all 6]} — matches UI.
- `/api/bnr/enquiries/14` → {enquiry, followups:[{id, at, note, outcome, next_followup_on, user_name}]} — outcome values seen: "Follow-up", "Duplicate override" (select offers the spec's Called/Visited/Email/WhatsApp; free-form server values render fine in history).
- `/api/students/facets` → grades[{id,name}] ✓; `/api/academics/grades` → grades[{id,name,…}] ✓ (wizard grade select values = id).
- `/api/bnr/settings` → {settings:{application_fee:500, identifier_rules:{PEN:{required_at:"admission"},…}}, id_types} — drives the step-6 fee line + admit-required PEN check.
- `/api/bnr/applications/229/admit-preview` → {application, sections[{id,name}], identifiers:{}, next_admission_no:"BNR/ADM/2026/0005", fee_structure_preview[{id,name,term,total}], structure_total, ay{id,name}} ✓.
- `/api/bnr/holders/application/229/identifiers?reveal=1` → {identifiers:{}, can_reveal:true} ✓ (reveal button only renders when a value is on file).
- `/api/bnr/desk/summary?holder_type=application|student&holder_id=…` → 200 both — collect-desk deep links work.

## Params contract relied on (downstream)
- `finance:fee {tab:"collect", holder_type:"application"|"student", holder_id}` (app.tsx:229 → FeeManagement params → BnrCollectDesk routeHolder {type,id}).
- `admissions:manual {enquiry_id}` (app.tsx:178), `admissions:application {id}`, `students:profile {id}`.
- Enquiries-tab onNotice banner type: {tone:"info"|"success"|"danger"|"ai", text} (matches AdmissionsPipeline notice state).

## Quality gates
- `bunx tsc --noEmit | rg "bnr-admissions|views/admissions"` → EMPTY (repo's 872 pre-existing errors all in scripts/ + unrelated files).
- `bun run lint` on scope files → only two pre-existing "unused eslint-disable" warnings (both directives exist at HEAD; line-shifted, not introduced).
- Dev server: `GET / 200`, no compile errors in /tmp/learnx-dev.log after edits.

## Notes for future agents
- Do NOT navigate to "finance:collect-bnr" — no such view. Use finance:fee with tab=collect.
- Convert POST returns {enquiry, draft, duplicates}; spec says just navigate with draft.enquiry_id (duplicates in that response are informational; the wizard prefill re-fetches via GET /api/bnr/enquiries/:id).
- Discard-prefill clears form values but keeps enquiry_id on submit (linkage to the converted enquiry is intentional).
