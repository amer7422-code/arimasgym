# AUD-001 — PR #7 Invoicing Reconciliation Against Current main

**Date:** 2026-12-05  
**Canonical specification:** `docs/MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md`  
**Current baseline:** `main @ 4f00f6494ec78e1ab45abe5eb4371b9948777769`  
**Source PR:** [#7](https://github.com/amer7422-code/arimasgym/pull/7)  
**Original PR head:** `023e9dd4760b0d2370ded0c93b473500901aed8e`  
**Original base:** `execution/permission-check-2026-12-05 @ 28e3d00e5f9171bbf817a10b6b5ba56700cceb7a`

## 1. Executive decision

Do not merge PR #7 as-is. It is stacked on the old PR #6 branch rather than current main. Its PR diff reports 13 changed files, 1,028 additions and 19 deletions, but the head also inherits the old PR #6 branch state. A clean extraction must apply only PR #7's own changes to current main and must not reintroduce old currency, attendance, member-app, or other PR #6 changes.

The original CI run `47498496969` failed in E2E: 49 tests passed and 9 failed. The failures are not nine independent product defects. The first payment test now runs after the newly added FIFO test has already created a card payment, so the expected receipt number is off by one. That assertion aborts before `ids.pay1` is assigned; subsequent refund, cancellation, cash-close and report assertions then cascade with invalid/missing payment state. Separate access/member-app expectations also need to be reconciled against current main and isolated fixtures.

The safe invoice schema/migration was merged through [PR #13](https://github.com/amer7422-code/arimasgym/pull/13) at `9ba761ef724c5a418fc89ca9feeea838113d0fd1`. The runtime service/API integration was selectively ported, corrected and merged through [PR #14](https://github.com/amer7422-code/arimasgym/pull/14) at `4f00f6494ec78e1ab45abe5eb4371b9948777769`. PR #7 itself remains an obsolete stacked branch and must not be merged.

## 2. File-by-file disposition

| # | File | Reconciliation | Decision |
|---:|---|---|---|
| 1 | `docs/INVOICING-IMPLEMENTATION-PLAN.md` | Useful staged design, but its claim that the PR is schema-only is stale: the PR head also contains runtime service/API integration. It omits current-main baseline and verification levels. | ADAPT; retain as implementation plan only after accurately separating schema, service, API and UI gates. |
| 2 | `prisma/migrations/20261205120000_invoices_credit_notes_allocations/migration.sql` | Additive invoice, credit-note and allocation tables; NUMERIC amounts; append-only guards; deferred header/line totals; payment/refund/allocation constraints. No backfill. | CANDIDATE; review lock ordering, constraint coverage, invoice numbering and rollback/expand strategy before porting. Do not run in production. |
| 3 | `prisma/schema.prisma` | Adds Invoice, InvoiceLine, CreditNote, CreditNoteLine and PaymentAllocation models and relations. No tenant model. | CANDIDATE; port only invoice-related additions onto current main schema; verify Prisma diff against SQL migration. |
| 4 | `src/common/permissions.ts` | Adds invoice.read, invoice.issue, credit_note.issue and payment.allocate to permission registry/role grants. | ADAPT; verify least privilege and ensure every granted permission has a real API operation. invoice.issue and credit_note.issue are not yet exposed as general issue endpoints. |
| 5 | `src/domain.modules.ts` | Registers invoice controllers/service. | PORT with service/API only after provider graph and module tests pass. |
| 6 | `src/finance/finance.controller.ts` | Adds payment allocation endpoint with Idempotent and payment.allocate. | CANDIDATE; keep only after DTO validation, API contract, retry semantics and permission matrix are tested. |
| 7 | `src/finance/finance.dto.ts` | Adds optional invoiceId to collection DTO. | PORT with controller/service; validate UUID and document direct-target versus FIFO behavior. |
| 8 | `src/finance/finance.service.ts` | Integrates payment collection with allocation, blocks refunds against allocated amounts, returns allocations. | CANDIDATE; reconcile onto current-main currency-specific balance logic. Manual reallocation currently initializes remaining from full payment amount rather than subtracting existing active allocations; DB trigger is a backstop but can surface a raw database error instead of a domain conflict. |
| 9 | `src/finance/invoices.controller.ts` | Adds invoice read/list and allocation reversal routes. | CANDIDATE; verify all actions and class/method permissions. No manual invoice or credit-note issue route exists in this increment. |
| 10 | `src/finance/invoices.dto.ts` | Adds list, allocation and credit-note DTOs. | ADAPT; remove unused DTOs or implement their operations; add semantic date validation and API catalog entries. |
| 11 | `src/finance/invoices.service.ts` | Issues subscription invoices, FIFO/direct allocation, reversals, subscription credit notes, list/detail. | CANDIDATE; fix repeat-allocation remaining amount and establish consistent payment/invoice row-lock order to avoid deadlock between allocation and credit-note release. Add concurrency/idempotency/branch-scope tests. |
| 12 | `src/subscriptions/subscriptions.service.ts` | Creates invoice alongside subscription sale; cancellation issues credit note instead of direct journal reversal when invoice exists. | CANDIDATE; preserve the existing LedgerService as sole journal writer; test legacy subscriptions without invoices and transactional rollback of sale+invoice. |
| 13 | `test/operations.e2e-spec.ts` | Adds invoice issuance, FIFO allocation, refund/cancel/credit-note and currency cases, but the file also inherits older PR #6 edits. | REBUILD selectively; apply only PR #7 test hunks to current-main tests, fix receipt sequence assumptions, isolate member fixtures, and keep cross-currency access-policy assertions out until a decision is recorded. |

## 3. Specific technical findings

### 3.1 Database integrity strengths

- Monetary fields use PostgreSQL NUMERIC and Prisma Decimal.
- Invoice and credit-note documents/lines are protected against update/delete.
- Payment allocations are append-only and may be reversed once.
- Payment allocation checks member and currency equality.
- Deferred triggers check invoice header totals against lines and credit-note totals against credit-note lines.
- Refunds are limited to the unallocated portion of a payment.
- No second ledger is introduced; journal entries are posted through LedgerService.
- No tenant columns or production backfill are included.

### 3.2 Required corrections before acceptance

1. **Repeat allocation:** `allocatePayment()` starts with `payment.amount` every time. For an existing payment with active allocations, calculate the remaining allocatable amount as payment amount minus refunds and active allocations before allocating again. Return a domain-level 409 for no remaining amount; do not rely on a SQL trigger error as normal control flow.
2. **Lock ordering:** allocation trigger locks payment then invoice. Credit-note flow locks invoice first and may then insert retained allocations, whose trigger locks payment. Concurrent allocation and credit-note release can invert lock order. Establish one lock order across both workflows and add a race test.
3. **Currency/access policy:** the stacked branch changes access denial to `balances.some(balance > 0)` across currencies. This is not part of the 13-file PR #7 delta and must not be inherited from PR #6. Keep current main's branch-currency decision until product policy explicitly decides otherwise.
4. **Invoice coverage:** current runtime issues subscription invoices only. Manual invoice/opening balance issuance, credit-note issuance for non-subscription invoice lines, tax-account policy, pagination and printable UI are not implemented by this PR.
5. **API completeness:** invoice.issue and credit_note.issue permissions exist but no corresponding general issue endpoint is provided. Mark them planned or implement the full permission-protected operation before claiming those permissions are live.
6. **Concurrency and audit:** test payment allocation versus refund, credit note versus allocation, duplicate idempotency keys, partial allocation reversal, multi-branch visibility and audit atomicity.
7. **Migration discipline:** validate the generated Prisma schema/migration diff on a clean database. This is not approval to migrate a production database or perform a backfill.

### 3.3 Original CI failure interpretation

Run `47498496969` reported 49 passed / 9 failed in E2E. The first observed failure is a stale receipt-number expectation: the added FIFO test creates a card payment before the pre-existing cash-payment test, consuming the first receipt sequence. That aborts the cash test before `ids.pay1` is assigned, explaining later invalid-payment/refund/cancel/cash-close/report failures. The all-branches access and member-app expectations also require fixture isolation and comparison with current main; they must not be “fixed” by copying the old PR #6 cross-currency behavior.

## 4. Porting outcome

1. Schema + migration were ported through PR #13, including deterministic invoice→payment lock order; CI passed Prisma validation, empty PostgreSQL 16 migration, schema/migration diff, lint, typecheck, build, unit and E2E checks.
2. Runtime integration was ported through PR #14 from current main, without copying PR #6 inherited attendance/member-app/currency behavior.
3. Subscription sales now issue immutable invoices in the same transaction as the existing LedgerService journal posting.
4. Payment collection allocates FIFO or to a requested invoice; manual allocation and reversal endpoints are permission-protected and idempotent.
5. Refundable amount excludes active allocations; subscription cancellation issues a credit note and releases excess allocations before refund.
6. Repeat allocation now calculates the remaining amount after active allocations and refunds. Candidate invoices are locked deterministically before the payment; credit-note release follows the same invoice→payment order.
7. E2E coverage was rebuilt on current main for invoice issuance, allocation, credit-note cancellation, immutability, branch scope, permission denial and excess member credit.
8. PR #14 CI run `47509578615` passed all jobs. No production migration or legacy backfill was run.

## 5. Remaining scope and boundaries

- Original PR #7 CI: failed (49 passed, 9 failed); the stacked branch is superseded by PR #13 and PR #14.
- PR #13 schema-only CI and PR #14 runtime CI both passed on clean branches based on current main.
- No production migration, legacy backfill, deployment or production database operation was performed.
- Cross-currency access policy remains unchanged; PR #6's cross-currency denial change was deliberately excluded.
- Manual invoice/opening-balance issuance, non-subscription credit notes, configured tax-account policy, invoice pagination/print output and frontend invoice screens remain future work.
- General `invoice.issue` / `credit_note.issue` operations are not implemented by this increment; permission keys must remain documented as planned until real endpoints exist.
