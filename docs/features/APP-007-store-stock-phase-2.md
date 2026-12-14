# APP-007 Phase 2: Store stock (opening balance, adjustments, low stock)

**Status:** implemented on `feat/store-stock-phase2` (not merged).

**Owner approval, 2026-12-14** covers:
- building Phase 2 with the defaults below;
- local checks;
- opening a PR that runs CI.

The merge and the production migration each need a separate approval and a Neon backup first.

**Builds on:** Phase 1 (`docs/features/APP-007-store-catalog-phase-1.md`, merged in #180).

## Rules

**Tracking.** A product is stock-tracked once it has an opening balance (`product_stocks` row). A product with no opening balance is "not tracked".

**Quantities:**
- One balance per product. Products are branch-local, so this is a per-branch balance.
- Kept in the product's base unit, with up to 3 decimals (for example 1.5 kg).

**Never negative:**
- A database CHECK keeps the balance at zero or more.
- Every removal is one atomic `UPDATE ... WHERE quantity + delta >= 0`.
- Of two concurrent removals of the last units, exactly one succeeds; an e2e test covers this.

**Movements:**
- Every change writes an append-only `stock_movements` row: reason, signed delta, balance after, note and actor.
- The table is protected by the existing `forbid_change()` trigger, like the journal and the audit log.
- Every change is also audited: `STOCK_OPENED`, `STOCK_ADJUSTED`, `STOCK_THRESHOLD_SET`.

**Reasons and the direction each allows:**

| Reason | Direction | Note |
|---|---|---|
| OPENING | First balance only | — |
| RECEIVED (استلام بضاعة) | Add | — |
| RETURNED (مرتجع) | Add | — |
| DAMAGED (تالف) | Remove | — |
| EXPIRED (منتهي الصلاحية) | Remove | — |
| LOST (مفقود) | Remove | — |
| COUNT_CORRECTION (تصحيح جرد) | Either | — |
| OTHER (سبب آخر) | Either | Required |

**Status:**
- OUT at zero.
- LOW at or under the product's low-stock level, when one is set.
- Otherwise IN_STOCK.

**Archived products** cannot have their stock changed until they are restored.

**Sales are not part of this phase.** Phase 3 (POS) will decrement stock through `InventoryService` in the same transaction as the sale.

## Permissions

| Permission | Allows | Default roles |
|---|---|---|
| `stock.read` | Stock badge, low-stock count and filter, movement history | OWNER, BRANCH_MANAGER, RECEPTIONIST, ACCOUNTANT |
| `stock.adjust` | Opening balance, add/remove, low-stock level | OWNER, BRANCH_MANAGER |

- The `stock` field appears on product responses only when the caller holds `stock.read` in that branch.
- The `stock=` filter returns 403 without `stock.read`.
- The interface hides controls the caller cannot use.

## Interface

**Product list:**
- A badge on each product: «متبقي N», «نفذت الكمية» or «غير متتبَّع».
- A «N منتج مخزون منخفض» chip on the welcome card that filters the list.
- A stock filter: all, low or out, out only.

**Product dialog, «المخزون» section:**
- «بدء تتبّع المخزون» with an opening balance and an optional warning level.
- The current balance and status.
- Add/remove with a reason and a note.
- The low-stock level.
- The latest 20 movements, with actor and time. Times are shown in the product's branch time zone.
- The history has three distinct states: loading, empty («لا توجد حركات بعد.»), and failed («تعذر تحميل سجل الحركات.» with «إعادة المحاولة»).

## Migration

`20261214120000_app_007_stock_foundation` is additive only:
- 1 enum and 2 tables;
- CHECK constraints;
- an immutability trigger reusing `forbid_change()`;
- branch-integrity triggers (added after review): a `product_stocks` row must carry its product's branch, a `stock_movements` row must carry its stock row's branch, and a product that tracks stock cannot change branch.

The checks lock the parent row `FOR SHARE`, so they hold under concurrency. A parent `branch_id` change takes `FOR NO KEY UPDATE`, which conflicts with `FOR SHARE`, so whichever transaction comes second waits and then sees the first one's committed result. A plain `EXISTS` check, or the foreign key's own `KEY SHARE` lock, would let both commit and leave the rows inconsistent.

`test/inventory.e2e-spec.ts` covers three races, each confirmed blocked on a row lock through `pg_stat_activity`:
1. stock created during a product move;
2. a product moved during stock creation;
3. a movement recorded while the stock row is re-pointed.

All three tests failed against the unlocked version.

The only change touching an existing table is the `products_branch_locked_by_stock` trigger; it adds no column or index and blocks only a branch change on a product with stock.

Rollback before any data:
1. Drop the `products_branch_locked_by_stock` trigger.
2. Drop the three branch-integrity functions.
3. Drop the two tables and the enum.

## Invariant for later phases

`InventoryService` is the only writer of `product_stocks` and `stock_movements`. POS (phase 3), purchases and returns must call it inside the same transaction as the sale or document. They must never update the balance directly.
