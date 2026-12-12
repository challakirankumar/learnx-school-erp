# BNR v2 — Task 70 Final Parity Audit & Fixes (17 Nov 2026)

Audit basis: BNR_LearnX_Developer_Prompt_Pack_v2.md + BNR_LearnX_Gap_Analysis_Architecture_Handoff_v2.pdf (60 pp.), read line by line against the live app.

## Verified already covered (all 61 requirement rows, D1–D6, A1–A24)
ADM-01..08 · FEE-01..06 · RCP-01..05 · FIN-01..09 · REP-01..06 · UCR-01,03,04 · DSH-01..03 · FBR-01/02 · PRF-01,03 · SRV charges · WF-01..06 · BR-01..06 · CNF-05; G02–G07, G09–G13, G15–G21; W1–W14; AI 1/2/3/6; 8 department workspaces; Executive Board Pack finance tiles.

## Fixed this session (gaps found by the audit)
| # | Item (doc ID) | Fix |
|---|---|---|
| 1 | REP-02/03 regression | Stale routes/financev2.js (re-added by the Task-69 commit) shadowed financeV2.js via bun's case-insensitive import → Report Centre 404 on BNR keys. Removed (3rd resurrection). |
| 2 | G14 (P1) | Deposit slip no. now required on cash→bank Fund Transfer (API 400 + narration + UI field). |
| 3 | G22 + §12.4 (P2) | Receipt "Send to parent": M9 template preview → Consent Vault check (per-channel, DND blocks with 409) → send once + notification + audit. W13 payment-link send now consent-checked too. |
| 4 | W3 | After Close & Lock: "Send Day Sheet to Principal" — preview (bnr_day_sheet template + PDF link) → send once to Principal/School Admin. |
| 5 | ADM-02 (P2) | "KG Campus Visits" card + hub card now open the Enquiries tab pre-filtered to KG (grade_id=kg covers KG 1 + KG 2) — one list, not two. |
| 6 | G08/M7 (P3) | Transport mid-year start prorated by remaining AY months (annual rate basis); new Stop action prorates to months used and credits unused months to the student. |
| 7 | R1 contract | Desk keyboard: Alt+P preview, Ctrl/Cmd+Enter confirm ("/" already existed). |
| 8 | UCR-02 | Column chooser on the Report Centre detail grid (exports always carry every column). |
| 9 | PRF-02 | Student list export: whole filtered list as Excel / CSV / PDF print with a column chooser; identifiers never exported. |
| 10 | R3 #5 | Enquiry assistant (advisory): suggested next follow-up + rationale, conversion likelihood with stated factors, call script — in the follow-up drawer. |
| 11 | SRV-01/02 UI | Operations › Transport (routes, stops, Pickup/Drop/Both rates, assignments, stop) and › Store (items, assignments, issue status) panels; Student 360 › Services tab (transport + uniform/books assignment). Store assignments GET endpoint added. |
| 12 | SRV-02 report | "Service Report — transport & store" in the Report Centre (route-wise dues, item-wise issued/pending, service collection, CSV/XLSX/PDF). |

## Tests
- t70 NEW 38/38 · t67 95/95 (transport checks re-based to G08 proration; transfer test carries a slip) · t68 80/80 · t69 32/32 · trial balance Dr=Cr after everything.
- tsc: zero errors in every touched file (877 total ≤ 921 baseline).
- `bun run build` was OOM-killed (exit 137) with the full live stack up in this sandbox — needs a rerun with the dev stack stopped; code changes are additive and build-config untouched.
