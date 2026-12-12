# BNR Fee Management / Receipts / Finance UI — Work Record

## Task
Implement the BNR finance UI for the LearnX School ERP against the live backend at :3001.
Scope: `src/components/school/bnr-finance.tsx` (all BNR finance components), edits to
`src/components/school/views/finance.tsx` (FeeManagement tabs + FinanceHub cards + route
params) and `src/components/school/app.tsx` (lazy imports + two router cases + fee params).
No other files touched.

## Files + delta
1. **`src/components/school/bnr-finance.tsx`** (2197 lines) — all BNR finance UI:
   - `BnrCollectDesk({routeHolder})` — 3-zone desk (find student / fee position / payment).
     Server-verified preview → Idempotency-Key confirm → 2-up print. localStorage recents,
     "/" search hotkey, applicants with APP badge + stage, legacy invoices panel,
     percent-discount computation, multi-mode payment split with per-mode fields
     (UTR 12-digit, cheque 6-digit + bank + date, online ref + bank).
   - `Receipt2Up({data, preview})` — one A4 DocPage, STUDENT COPY + UPI/OFFICE COPY with
     dashed ✂ cut line, DUPLICATE/CANCELLED watermarks, QR (with graceful fallback),
     amount-in-words, mode line. Measured 794×1123 with 532px blocks; verified to hold
     10 heads with no overflow (injected 9 rows in live DOM → scrollHeight == 532).
   - `ReceiptRowActions` + `ReceiptViewModal` / `ReceiptReviseModal` (R{n}→R{n+1} with
     read-only left pane, amber diff, merged head list = desk balances ∪ receipt lines)
     / `ReceiptCancelModal` (reason ≥5) / `ReceiptHistoryModal`.
   - `BnrReceiptsTab` — register with from/to, mode, status, user, q filters + Pager.
   - `BnrFeeAssignmentTab` — grade/section dry-run preview → commit (created/skipped).
   - `BnrFeeHeadsTab`, `BnrDiscountsTab` — masters with create modals + active toggles
     (409 "has postings" surfaced inline).
   - `BnrBankCashView` — balances KPIs, accounts table, ledger modal (from/to + running
     balance + client-side CSV export), add-bank-account modal, fund-transfer (contra)
     modal, day sheet (◀ ▶ nav, cash block, bank blocks, overall strip + contra note,
     transactions table, denominations tally, variance reason, Close & Lock / Reopen).
   - `BnrExpensesView` — payment vouchers register (filters + Pager), new-payment modal
     (vendor fill, non-cash → bank + reference), revise + cancel with reason, voucher
     print via printFromUrl, expense-heads modal.
2. **`views/finance.tsx`** — imports the BNR components; FeeManagement gains
   "Collect Fee" (BnrCollectDesk with routeHolder), "Receipts", "Fee Assignment" tabs;
   StructuresTab gains sub-tabs (Structures | Fee Heads | Discounts); FinanceHub gains
   "Bank & Cash" + "Expenses & Payments" cards; FeeManagement accepts `params`
   (tab, holder_type, holder_id) with tab sync effect.
3. **`app.tsx`** — lazy imports BnrBankCashView + BnrExpensesView from bnr-finance;
   exactly two router cases `finance:bnr-bank` and `finance:bnr-expenses`; `finance:fee`
   now passes `params={params}` to FeeManagement.

## Verification performed (READ-ONLY against backend)
- Login + GETs verified live shapes: fee-heads, discounts, expense-heads, balances,
  desk/search, desk/summary (student 330 with dues), receipts list/detail/history,
  expenses list, day-sheet (close.status=reopened), cash ledger, students facets,
  expense voucher HTML, receipts/:id/print.
- Browser smoke test (agent-browser, headless): Finance hub cards → Bank & Cash view
  (KPIs, accounts, day sheet 30 vouchers, cash tally, disabled Close&Lock) → ledger
  modal with running balances → fund transfer + add account modals; Fee Management →
  Collect Fee desk (search "grover", select Aadhya Grover, check Tuition → pay=32,199
  default, Preview enabled / Confirm&Print correctly disabled — POSTs deliberately NOT
  executed); Receipts register + History modal + Print (2-up A4 DocPreview verified via
  DOM + measured 794×1123) + Revise modal (R2→R3 with live balances); Fee Assignment;
  Structures → Fee Heads / Discounts sub-tabs; Expenses view + New payment modal.
- Deep-link test: localStorage route `{tab:"collect",holder_type:"student",holder_id:330}`
  → reload → Fee Management opens on Collect Fee with the student auto-selected.
- `bunx tsc --noEmit | rg "bnr-finance|views/finance"` → EMPTY (0 lines).
- `bunx eslint` on the three in-scope files → clean (repo-wide `bun run lint` OOMs on
  unrelated scripts/, so lint was scoped).
- dev log (`/tmp/learnx-dev.log`) — all BNR API calls 200, no compile errors.
  NOTE: `/home/z/my-project/dev.log` does not exist in this sandbox; the running dev
  server logs to `/tmp/learnx-dev.log` and `.zscripts/dev.log`.

## API mismatches / notes for future agents
- **QR endpoint**: `GET /api/finance/v2/qr?text=…` only renders payout-advice verify
  links (`…/api/finance/v2/payout-advices/{no}/verify`). Receipt verify URLs
  (`/verify/receipt/<token>`) are rejected with 400 "QR rendering is limited to document
  verification links". `ReceiptQr` therefore falls back (onError) to a bordered
  "Verify code <token>" box and the receipt footer prints the verify_url — receipts stay
  verifiable; QR shows once the backend widens the allowlist.
- Day-sheet `transactions[].mode` is always null from the API — a Mode column is not
  rendered (would be noise); spec's column list was adapted.
- Everything else matched the contract exactly (incl. `close.status:"reopened"` with
  `reopened_by`/`reopen_reason`, `printed_count` increment on GET /print, 409 messages).

## Fix applied in this session
- `ReceiptReviseModal`: editable heads are now the UNION of live desk balances and the
  receipt's own lines (orphan line heads are never silently dropped from a revision);
  removed the now-redundant empty-list fallback in the render.
