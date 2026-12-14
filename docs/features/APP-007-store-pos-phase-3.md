# APP-007 Phase 3: Point of sale and orders

**Status:** implemented on `feat/store-pos-phase3` (not merged).

**Owner approval, 2026-12-14:**
- Phase 3 scope, which touches money, approved explicitly.
- The four money decisions below.
- Local checks.

Pushing (CI), merging and the production migration each still need the owner's approval; the migration also needs a Neon backup first.

**Builds on:**
- Phase 1, catalog (#180).
- Phase 2, stock (#181): `InventoryService` is the only writer of stock.

## Owner decisions

| Decision | Choice |
|---|---|
| Customer | Walk-in or member. The member is optional only on point-of-sale invoices and payments; every other invoice and payment still requires a member. |
| Revenue account | New ledger account `4100 Store sales revenue`, separate from `4000 Membership revenue`. |
| Cancellation | Whole sale only, by `pos.cancel`: credit note, refund by the same method, stock returned, reason required. |
| Discount | Whole-sale amount or percentage, by `pos.discount` only, and it cannot cover the whole sale. |
| Cash drawer | A cash sale and a cash refund need an open cash session in the branch, the same rule `main` already applies to every cash subscription payment and refund. Making the drawer optional (APP-007 decision 17) is built later with the drawer feature, for all cash at once. |
| Channel | Every sale records its sales channel. Only `IN_BRANCH` exists now; the online store and staff orders (decision 1) add their own values later. |

## Alignment with the recorded APP-007 decisions (Draft PR #178)

| Decision | This phase |
|---|---|
| 1. Channels: branch, online store, staff orders | `pos_sales.channel`, `IN_BRANCH` only. The model does not block the other two. |
| 2. Branch pricing; no membership pricing | The sale uses the branch product's price, the same for a member and a walk-in. |
| 10. No negative stock on any channel, no bypass | Conditional update plus database CHECK. Concurrent last-unit sales are tested. |
| 17. Cash drawer optional and owner-configurable | Not built yet; today's rule (open session for cash) applies, as above. |
| 18. Configurable returns | Only whole-sale cancellation in this phase (owner decision). Partial returns and return policy come later. |
| 19. Discount combination rules | One whole-sale discount only. Promotions come later. |
| 22. POS UX: categories as horizontal buttons, product cards with images, visible cart | Implemented in «نقطة البيع». |

## Defaults

**Payment:**
- Paid in full at the sale, by one method: CASH, CARD, BANK_TRANSFER or MOBILE_WALLET.
- Cash needs an open cash session in the branch, so it is counted when the drawer closes.
- No credit sales in this phase.

**Selling:**
- Only ACTIVE products of the sale's branch that are shown at the point of sale, priced in the branch currency.
- Quantities are in the product's base unit, up to 3 decimals. Sale units (unit options) come in a later phase.

**Stock:**
- Tracked products go down through `InventoryService.recordSale` with a SALE movement; a sale larger than the balance is refused (409, nothing written).
- Untracked products sell without a movement.

**Not included:**
- No tax.
- No cost of goods: products have no cost price yet.

**Numbers:** the invoice (`INV-…`), receipt (`…-000123`) and credit note (`CN-…`) use the branch's existing counters.

## One transaction, existing finance path

**A sale (`POST /pos/sales`)** runs in one database transaction:
1. `pos_sales` row.
2. `InventoryService.recordSale`: stock rows updated in product-id order, a fixed lock order, so concurrent sales cannot deadlock.
3. `InvoicesService.issuePosInvoice`: invoice (source `POS_SALE`), lines with their share of the discount, and journal entry Dr 1100 receivables (member or none), Cr 4100.
4. `FinanceService.recordPosPayment`: payment and journal entry Dr method account, Cr 1100, allocated exactly to the invoice.
5. Audit `POS_SALE_COMPLETED` and outbox `pos.sale.completed`.

If any step fails, nothing is written. The journal is written only by `LedgerService`, and there is no second ledger or payment path.

**A cancellation (`POST /pos/sales/{id}/cancel`)** runs in one transaction, holding the sale row lock:
1. `InvoicesService.creditPosInvoice`: credit note for every line (Dr 4100, Cr 1100), which releases the allocation.
2. `FinanceService.refundPosPayment`: the full amount back by the same method, through the same refund writer as manual refunds. A cash refund needs an open drawer. The request must carry `refundConfirmed: true`: the cashier confirms the money was actually handed back before it is recorded. An optional `refundReference` (card or transfer refund number) is stored on the refund payment.
3. `InventoryService.reverseSale`: SALE_CANCELLED movements put back exactly what the sale took.
4. Sale marked CANCELLED, with time, actor, reason and the cancellation's idempotency key.
5. Audit `POS_SALE_CANCELLED` and outbox `pos.sale.cancelled`.

Two concurrent cancellations: exactly one succeeds and the other gets 409; an e2e test covers this.

**Idempotency:** sale and cancel both need an `Idempotency-Key`. The POS persists the exact unresolved sale payload and its key in browser storage, scoped to branch and cashier. While the outcome is unknown, sale inputs remain locked and retries reuse that exact payload/key, including after a reload. The cashier cannot discard an unresolved attempt from the POS. It remains locked until the same payload/key retry returns the stored sale. If the browser recovery record is damaged or unavailable, the POS blocks new sales and requires owner/support recovery; it must not silently treat the record as absent. Cancellation keeps its own idempotency key.

The HTTP idempotency record is dropped when a request fails, including a failure after the transaction committed (for example while building the response). So the key is also stored with the money, in the same transaction:
- `pos_sales.idempotency_key`, unique per cashier. A retry with the same key returns the stored sale; the same key with a different cart gets 422; a concurrent duplicate hits the unique index and returns the stored sale.
- `pos_sales.cancel_idempotency_key`, written with the cancellation. A retry by the same cashier with the same key returns the cancelled sale; any other request on a cancelled sale gets 409.

E2E tests make the response fail after commit and prove the retry neither sells nor refunds twice; with the stored key removed, both tests fail.

**Cash drawer lock:** every cash path (`POST /payments`, manual refund, point-of-sale sale and cancellation refund) reads the open session with `SELECT … FOR SHARE`. Closing takes `FOR UPDATE`, so a payment and a close never interleave: the payment either lands in a session its close counts, or waits for the close and gets 409. PostgreSQL concurrency tests (`test/cash-session-concurrency.e2e-spec.ts`) hold a close open, confirm each path is blocked on the lock, and check that nothing is written; with the lock removed, they fail. The fix to `POST /payments` and manual refund changes code already on `main` (pre-existing race found in review).

**Settling an unknown sale result (owner-approved 2026-12-14):** an HTTP status alone never proves a sale did not happen (branch and permission checks run before the stored-key lookup, and a sale can commit before its response is lost). So the screen never clears a pending sale on an error. Only the server decides, by settling the attempt:

- `POST /pos/sales/attempts/{key}/resolve` (`{ branchId }`): the cashier's own attempt. Any signed-in staff member with access to the branch, for their own key only; it does not need `pos.sell`, so an attempt can still be settled after that permission is removed.
- `POST /pos/sales/attempts/resolve` (`{ branchId, cashierId, idempotencyKey }`): a manager with `pos.cancel` in the branch settles another cashier's attempt, for example when the cashier lost access. The screen shows the attempt key for this.

Both take the attempt's advisory lock (`pg_advisory_xact_lock` on cashier + key) as the first statement of their transaction, as the sale transaction does. So settling waits for any request of the attempt still running, then:
- the attempt made a sale: `SOLD` with that sale;
- it did not: the key is recorded in `pos_sale_attempt_voids` and the answer is `NOT_SOLD`. A sale with that key is refused (409) from then on, so a request that arrives late can never sell after the screen was told it did not.

Settling is safe to repeat and needs no Idempotency-Key. Audit: `POS_SALE_ATTEMPT_RESOLVED` (SOLD) and `POS_SALE_ATTEMPT_VOIDED` (NOT_SOLD). The screen clears the pending attempt only on one of these two answers; a failed settle keeps it and selling stays blocked.

The browser's recovery record carries a fingerprint of its version, branch, cashier, attempt key and request, and the key must match the server's key pattern. A record that does not match (a key changed alone, an invalid key, or the earlier request-only format, which was never released) is treated as unreadable: no retry and no settling under that key, so a wrong key can never be settled as NOT_SOLD while the real attempt sold.

A recovery record the browser cannot read (damaged, mismatched, or local storage blocked) still blocks selling on that browser, with a message naming both causes. Support checks the cashier's sales in Orders before clearing it.

If settling returns SOLD for a sale that was later cancelled from Orders, the screen says the attempt made a sale that was later cancelled, not that it completed.

**Walk-in accounting:** receivables lines without a member net to zero for every sale and cancellation. The debtors report joins members, so walk-in rows never show there.

## Guards on existing finance routes

Point-of-sale money is changed only by cancelling the sale. The server refuses with 409:
- `POST /payments/:id/refund` and `POST /payments/:id/allocations` for a point-of-sale payment;
- `POST /payment-allocations/:id/reverse` for an allocation of point-of-sale money;
- allocating any other payment to a point-of-sale invoice.

Member payments never pick a point-of-sale invoice in automatic allocation. The cash screen hides manual refund for point-of-sale payments and says to cancel from Orders.

## Migration `20261214150000_app_007_pos_sales`

**Additive:**
- `pos_sales` table, with `idempotency_key` (unique per cashier) and `cancel_idempotency_key`.
- `pos_sale_attempt_voids` table (primary key cashier + key, branch foreign key), append-only by trigger (`forbid_change()`), so a settled key is never deleted or reused.
- `pos_sale_id` on `invoices` (unique), `payments` and `stock_movements`.
- `product_id` on `invoice_lines`.
- Enum values `InvoiceSource.POS_SALE` and `StockMovementReason.SALE`/`SALE_CANCELLED`, and new enums `PosSaleStatus`, `PosDiscountType` and `SalesChannel`.
- Ledger account `4100`.

**One relaxation:** `invoices.member_id` and `payments.member_id` become nullable. The CHECKs `invoices_member_or_pos_sale_chk` and `payments_member_or_pos_sale_chk` allow a null member only on point-of-sale money.

**Database guards:**
- `invoices_pos_sale_source_chk`: exactly the POS_SALE invoices have a sale.
- `stock_movements_pos_sale_reason_chk`: exactly SALE and SALE_CANCELLED movements have a sale.
- Discount range and cancellation-field consistency CHECKs on `pos_sales` (the cancel key is present exactly when the sale is cancelled).
- Triggers:
  - `pos_sales_identity_fixed`: branch, member, cashier, time, discount, channel and idempotency key never change, and a cancelled sale never changes again.
  - `pos_sales_no_delete` (`forbid_change()`).
  - `invoices_pos_sale_matches`, `payments_pos_sale_matches`, `stock_movements_pos_sale_matches`: these carry the sale's branch, and money also carries the sale's member.

  The sale's branch and member are fixed, so these checks cannot race a change.

**Rollback before any sale exists:**
1. Drop the triggers and functions, the CHECKs, the new columns, `pos_sale_attempt_voids`, `pos_sales` and the three new enums.
2. Delete account `4100`.
3. Restore `NOT NULL` on the two member columns.

Enum values added to existing types stay; they are harmless.

## Permissions (owner-approved mapping)

| Permission | OWNER | BRANCH_MANAGER | RECEPTIONIST | ACCOUNTANT |
|---|---|---|---|---|
| `pos.sell` | ✓ | ✓ | ✓ | — |
| `pos.discount` | ✓ | ✓ | — | — |
| `pos.cancel` | ✓ | ✓ | — | — |
| `order.read` | ✓ | ✓ | ✓ | ✓ |

Every route checks its permission and the branch scope on the server. Hiding something in the interface is not authorization.

## Interface

**«نقطة البيع»** (Store menu and a home quick action):
- Product cards; a scanned barcode is added directly.
- Cart with quantities.
- Customer: walk-in or member search.
- Discount, payment method, live totals and «إتمام البيع».

**«الطلبات»:**
- Search and filters, and the list.
- Order dialog with lines and totals.
- «إلغاء البيع» with a reason, a required check «أؤكد أن المبلغ أُعيد للعميل فعليًا», and a refund reference for card or transfer sales; then the credit note and refund numbers.

Invoices and Cash pages show «زبون عابر» where there is no member.

## Tests

- **Unit:** `src/pos/pos.rules.spec.ts` covers pricing, the discount spread to the cent, and limits.
- **E2E:** `test/pos.e2e-spec.ts`, 14 tests:
  - permissions and idempotency;
  - a walk-in cash sale with ledger, stock and invoice checks;
  - a discount by role;
  - failed sales write nothing;
  - concurrent sales of the last units;
  - finance guards;
  - orders list and filters;
  - cancellation;
  - balanced books and database guards;
  - concurrent cancellations;
  - refund confirmation and reference;
  - a lost response after commit never sells or refunds twice, and a reused key with a different body gets 422.
- **E2E sale attempts:** `test/pos-sale-attempts.e2e-spec.ts`, 7 tests: SOLD after a lost response, NOT_SOLD is final (a late request gets 409), settling waits for a sale still running, a sales-versus-settling race never both sells and settles NOT_SOLD, who may settle, and settled rows are final. Without the lock in the sale transaction, or without its check of settled keys, these tests fail.
- **E2E concurrency:** `test/cash-session-concurrency.e2e-spec.ts`, 4 tests against PostgreSQL locks (sale, cancel refund, collection and manual refund versus a drawer close, and a sales-versus-close race).
- **Frontend unit:** `PosPages.test.tsx`.
- **Browser:** `test/ui/store-pos.spec.cjs`.

## Invariant for later phases

The customer app store (phase 4), purchases and returns must reuse these services:
- `InventoryService` for stock;
- `InvoicesService`/`FinanceService` for money.

They must never write `product_stocks`, `stock_movements`, invoices, payments or the journal directly.
