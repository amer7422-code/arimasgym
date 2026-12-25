# INV-01: cost price, suppliers, purchases and transfers between branches

Owner's approval (2026-12-25): «ابنِ المخزون», answering a question that offered it as cost price, suppliers, purchases and
transfers between branches, said that it adds tables to the database, and promised that nothing is pushed before they
approve. The migration was approved for the build only. Pushing, merging and applying it to production each need their own
yes.

## 1. What it adds

**Store > Inventory and purchases** (`#/store/inventory`), for the branch in view:

- **Stock**: every active product with its balance, average cost and value, and which ones run low or have no cost.
- **Count**: write what is on the shelves; every difference is corrected together. Goods sold while somebody counts are
  not taken for missing ones, because the count is compared with the balance the screen showed.
- **Purchases**: supplier, day, their invoice number, and each product with its unit, quantity and price. A carton is
  turned into pieces. The goods enter the stock at once.
- **Paying**: in full or in parts, from the purchase itself. It is an expense of the branch.
- **Suppliers**: one list for the club, with what each is still owed. A supplier is switched off, never deleted.
- **Between branches**: one branch sends, the other receives into its own product. The app suggests the product with the
  same barcode, code or name. Until it is received, either side cancels it and the goods go back.
- **Product profit**: sales less what the goods cost on the day they were sold, and what was damaged, expired or lost.

## 2. The rules

- **Average cost**: (what was there × its cost + what came in × its cost) ÷ all of it. The first known cost counts for
  everything on the shelf. Whoever may adjust stock and see costs can also write it by hand. Every movement keeps the cost
  of its day, so a later price never changes an old profit.
- **Currency**: a purchase is in the branch's currency, and only products priced in it can be on it. A transfer carries
  the cost only when both products are priced in one currency.
- **A product whose stock is not tracked yet** starts here: the form asks how many are already on the shelf.
- **Cancelling a purchase** takes its goods back out. It is refused while a payment stands, or when some of the goods are
  already gone.
- **Paying** never goes past what is owed. A payment that waits for approval counts as spoken for.

## 3. Links to the rest of the system

| Part | What happens |
|---|---|
| Expenses | A payment to a supplier is an expense in the category «بضاعة للبيع»: the branch's approval limit, the open drawer and the reference rules hold, and the expenses page shows the purchase number |
| Accounts | Only the payment writes an entry, through `LedgerService`: debit 5270 Goods for resale, credit cash, bank or wallet. Purchases, transfers and counts write none |
| Reports | Net profit counts a purchase on the day it is **paid**. The product profit here counts the cost on the day the goods are **sold**, so the two differ by design |
| Point of sale | A sale takes from the same stock and keeps the cost; a cancelled sale brings back the same cost |
| Bell | `stock.transfer_incoming`, one card for each receiving branch, for holders of `stock.transfer` and `notify.stock` |
| Activity log | Purchases recorded and cancelled, suppliers, transfers sent, received and cancelled, counts and costs written |
| Staff app, later | The routes hold no screen of their own; purchases and transfers answer with `actions`, what the reader may do now |

## 4. Settings and permissions

Settings > Reception and sales > Customise the inventory page: hide or show each part and each button, and say whether a
purchase asks for the supplier (required), the invoice number and a note (optional). The server refuses a purchase
without what is required.

| Permission | Default |
|---|---|
| `purchase.read`, `purchase.record`, `supplier.manage`, `stock.cost.read` | owner, branch manager, accountant |
| `purchase.cancel`, `stock.transfer` | owner, branch manager |

Counting uses `stock.adjust`, and paying uses `expense.read` with `expense.record`. All can be changed in Roles.

## 5. Database (migration `20261225070000_inv_01_costs_suppliers_purchases_transfers`)

- New tables: `suppliers`, `purchases`, `purchase_lines`, `stock_transfers`, `stock_transfer_lines`.
- New columns, all empty on existing rows: `product_stocks.cost_price`, `stock_movements.unit_cost`, `purchase_id` and
  `transfer_id`, `expenses.purchase_id`.
- Three values in `StockMovementReason`, ledger account 5270, one ready expense category and six permissions.

Additive; no existing row changes. The rollback is written at the top of the migration. Production needs a fresh Neon
backup branch first, and the backup slots are full.

## 6. Not built

- Purchase orders before the goods arrive, returning part of a purchase, and goods held on consignment.
- An inventory asset account and a cost-of-sales entry at each sale. That belongs with the accounting work, which waits
  for the owner's decision.
- Expiry dates and batches, printing a purchase, and reading an invoice from a photo.
- Costs of goods sold before this: they show as not known.

## 7. Tests

`src/purchasing/purchasing.spec.ts`, `src/catalog/inventory.rules.spec.ts`, `test/purchasing.e2e-spec.ts` and
`InventoryPage.test.tsx`. No checks were run locally; verification pending.
