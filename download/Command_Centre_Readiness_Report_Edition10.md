# LearnX AI Command Centre — Readiness Report · Edition 10

**Edition 10.0 · "Work That Finishes" · 24 November 2026 — delivered and verified**

Every report, receipt, voucher and circular is now a real, numbered document you can see,
download as PDF or Excel, print and share. Approvals no longer depend on an OTP being
delivered. The Canvas is rebuilt around a bigger chat box, a document workspace and quick
actions. Built exactly per the Edition 10 PDF (§E1–E8, prompts H10 + M32–M36); nothing else
in the application was changed.

## What was built (mapped to the PDF)

- **§E2 One document model, four real formats (M32)** — one spec per document (typed columns
  money/int/pct/date/text, RAW paise and ISO dates), rendered by one engine to PDF (A4,
  letterhead, number/date/status badge, repeated headers, totals, amount in words — Indian
  thousand/lakh/crore with paise, signatures, DRAFT/VOID watermark, provenance, "Page x of y"),
  Excel (real numbers, ₹ lakh format, %, Excel dates, live SUM formulas, frozen styled header,
  auto-filter, About sheet), CSV (UTF-8 BOM, unit in header, totals row, provenance line) and
  the A4 print view (HTML) for Indic and Arabic text.
- **§E3 Document Vault and signed links (M33)** — every READ answer with a table and every
  completed write is auto-filed as LX/{KIND}/{seq} plus the business number
  (RCP/2026-27/…, V/2026-27/…). FINAL rows are immutable and never deleted (triggers). Signed
  links /files/{id}/download/{format}?exp&t (HMAC-SHA256 over id.format.exp, 24 h, constant-time
  compare; altered → 403, expired → 410) open on a phone with **no session** — the recording's
  raw 401 JSON page is gone. Privacy: producer, Principal, Super Admin (accountant for finance
  on her campus); others get 403. find_documents searches by number, name, title, kind.
- **§E4 Reports that understand the period (M34)** — 15 governed reports (Fees, Expenses &
  accounts, Attendance, Admissions/Staff/Library), each with a permission, typed columns,
  totals, KPIs; periods "this week, last N days, a month name, from 1 Oct to 15 Oct, this term,
  this academic year" everywhere; class-specific dues stay get_pending_fees and grouped finance
  stays build_report (no stolen commands). "… as excel" in the request returns the report and
  the Excel file in one go.
- **§E5 Fee counter (M35)** — record_fee_payment: student by name/adm no., amount defaults to
  the full due, mode asked if missing; preview = draft receipt (next number, amount in words,
  balance before/after, warnings for advance/missing reference); receipts over ₹1,00,000 route
  to the Principal; executes through Fee Collection; same-day undo voids. Verified in the
  browser end-to-end: Quick actions → form → plan → preview → one approval → numbered receipt
  LX/RCP/00423 · BNR/2026-27/000100, balance reduced by exactly ₹500.
- **§E6 Approvals that never wait for an OTP** — step-up setting per tenant (cc_setting,
  GET/POST /settings/approvals, Super Admin only): CONFIRM default (tick "I have checked this
  and confirm it" + reason → CONFIRM_SELF on the proof), AUTHENTICATOR (TOTP), SMS_OTP with
  automatic fallback to CONFIRM when no gateway — work is never blocked. Maker-checker kept
  (the requester never approves their own money request).
- **§E7 The Canvas, rebuilt (M36)** — composer 3–10 lines auto-grow, Enter sends / Shift+Enter
  new line, quick actions + voice + send in its bar; 50+ quick actions in 10 groups filtered by
  permissions, each asks at once or opens a mini-form that writes the sentence (auditable);
  Workspace tabs Result/Preview · Data (sort/filter, totals follow) · Files · How it was done
  (plain language, zero payload JSON); the document IS the answer; PDF · Excel · CSV · Print ·
  Share toolbar on every result; new pages: Reports gallery, Documents, AI Ecosystem (six
  layers, live values), Settings → Approvals; phone: two tabs, no sideways scroll at 390 px.
- **§E1 AI Ecosystem page** — the reference image's six layers mapped to the real LearnX
  components, every value read live.
- **§E8 API** — GET /runs/{id}/document · /runs/{id}/export/{pdf|xlsx|csv|html|json} (old
  /outputs/csv|xls serve the same files) · /documents · /documents/{id} ·
  /documents/{id}/file/{format} · /files/{id}/download/{format} · GET /reports ·
  GET·POST /settings/approvals · POST /conversations/say { …, run_id } — follow-ups act on the
  run on screen, and the follow-up layer now runs BEFORE interpretation (M34): "print this",
  "download it as Excel", "share it with the parent" are never mistaken for commands, while
  real commands ("print second term report cards for KG 1", reminders, payment links) pass
  through.

## Two bugs found and fixed while verifying in the browser

1. The quick-actions mini-form was nested inside the composer `<form>` (invalid HTML): the
   "Ask" button escaped to the outer form and did a raw GET navigation with
   ?student=…&amount=…, losing the conversation. The panel is now a sibling of the composer
   form; the mini-form composes the sentence — verified: "collect 300 from Meera Sethi by
   cash" is sent as a chat message.
2. "You asked: ''" in the trace for runs started from a clarify answer — now falls back to the
   RECEIVED proof payload's text.

## Verification (all green, 24 Nov 2026)

- **t83 (new): X01–X16 acceptance — 38/38**: money/words, typed columns, real files with the
  same total, signed links (no session 200 · altered 403 · expired 410), day book adds up and
  equals the receipts-module numbers, roles, fee counter with the balance actually reduced,
  follow-ups on screen (and X09: "print this" with nothing on screen explains), "… as excel"
  in one go, CONFIRM (400 without the tick, CONFIRM_SELF with it), settings governance and SMS
  fallback, maker-checker with the Principal's ticked reason, voucher with words and
  signatures, document privacy, every format for every kind.
- **e10_smoke 20/20** · **fx_smoke 16/16** (the 24 Nov recording replayed).
- **Full regression**: t67 95 · t68 80 · t69 32 · t70 38 · t72 59 · t73 37 · t74 53 · t75 46 ·
  t76 60 · t77 36 · t78 20 · t79 18 · t80 61 · t81 35 · t82 14 — all green. Suites adapted to
  the CONFIRM default (t73/t74/t75/t77/t78/t80/t82 pass `confirm: true`; the OTP machinery is
  still exercised through the opt-in), t75's defaulters journey moved to class 7 (the restored
  dataset carries the dues there), t77 generates its third-term batch before publishing, t80's
  leave-date flake fixed (one random draw, never a Sunday).
- **Browser (agent-browser)**: X01–X09 journeys — day book as a numbered document with the
  full toolbar, "print this" print view, Data/Files tabs, the fee counter through the
  Quick-actions form, the voucher with amount in words right after "✓ Done", plain-language
  "How it was done" (0 payload JSON), the four new pages, and 390 px phone layout with the
  Conversation/Workspace tabs and zero horizontal scroll.
- **tsc 877 baseline (0 Command Centre errors) · `npm run build` EXIT 0 (137 MB package).**

## Honest limits (from the PDF, unchanged where stated)

The PDF writer uses standard fonts (no Indic glyphs — those print from the HTML view, as the
document itself notes); module report data remain the real DB for fees/expenses/receipts and
the seeded stand-in where the kit specifies; the MCP approval page (cc7) still uses its
notification-code OTP for approvers — the chat, inbox and settings paths follow the step-up
setting (t76's M11 journey is unchanged and green).
