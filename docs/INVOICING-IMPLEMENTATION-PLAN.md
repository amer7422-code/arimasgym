# P1 Invoicing Implementation Plan

**Status:** schema and database integrity layer only; service/API/UI integration remains pending.  
**Branch:** `execution/p1-invoicing-2026-12-05`  
**Design source:** `docs/FINANCIAL-ARCHITECTURE.md`

## Scope of the schema increment

- `invoices` and `invoice_lines`: issued sales documents linked to one member, branch, currency, and immutable journal entry.
- `credit_notes` and `credit_note_lines`: correcting documents linked to source invoice lines and their own immutable journal entries.
- `payment_allocations`: explicit allocation of collected payments to invoices. Reversal is represented by reversal metadata; rows are never deleted.
- No direct `payments.invoice_id` column: an optional `invoiceId` in the collection request is only a target hint for the allocation operation. `payment_allocations` is the sole authoritative payment-to-invoice relation.

## Database invariants

1. Invoice and credit-note headers and lines are append-only. Corrections use credit notes; no issued document is edited or deleted.
2. Invoice header totals equal the sum of line gross amounts, discounts, tax, and line totals at transaction commit.
3. Credit-note header totals equal credit-note lines at transaction commit.
4. Credit-note lines must reference a line belonging to the same invoice and cannot exceed the uncredited source-line amount.
5. An allocation must reference a PAYMENT, not a REFUND; payment and invoice must belong to the same member and currency.
6. Active allocations cannot exceed the unrefunded payment amount or the invoice amount remaining after credit notes.
7. A refund cannot consume an amount already allocated to an invoice. Excess allocations must first be reversed in the same transaction.
8. Row locks serialize concurrent allocation, refund, and credit-note decisions. Monetary values use PostgreSQL NUMERIC and Prisma Decimal.
9. Journal entries remain written only through `LedgerService`. Invoice and credit-note records reference those journal entries; they do not create a second ledger.

## Implementation sequence after schema CI

1. **InvoiceService:** issue subscription/manual invoices in the same transaction as the source operation and journal posting; allocate invoice numbers using `BranchCounter` with a new `invoice` kind.
2. **Payment allocation:** direct invoice allocation when requested; otherwise FIFO by due date and issue date, within the same member and currency. Preserve unallocated credit when the payment exceeds open invoices.
3. **Refund and credit note flow:** reject refunds of allocated amounts; issue credit notes for cancellations/returns; reverse excess allocations before commit; post credit-note journal entries through `LedgerService`.
4. **Statements and balances:** expose open invoices, credits, unallocated payments, and member balances grouped by currency. Never net unlike currencies.
5. **Backfill:** write an idempotent, dry-run-capable backfill for legacy subscription sales and reversals. Do not run it against production until backup/restore is proven and a reconciled report is approved.
6. **API and permissions:** invoice read/issue, credit-note issue, allocation/reversal, branch-scoped list/detail, idempotency keys, audit events, and DTO validation.
7. **Dashboard:** invoice list/detail/print, payment allocation, credit note, and member statement.
8. **Acceptance:** concurrency tests, duplicate/idempotency tests, refund/allocation race tests, branch-scope tests, ledger balancing, currency isolation, migration from empty DB, and backfill reconciliation.

## Deliberate non-goals in this increment

- No legacy backfill.
- No change to current collection/refund/cancellation runtime behavior.
- No production migration or deployment.
- No tax calculation policy until jurisdiction and tax rules are confirmed.
- No tenant identifiers in the single-gym operational core.
