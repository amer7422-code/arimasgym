# APP-007 POS update, phase A: point-of-sale menu and held orders

**Base:** `main @ 4bd4a1a` (APP-007 phase 3 merged and deployed).
**Scope:** point-of-sale menu plus branch-shared held orders. Includes an additive table, three authenticated API routes and UI integration. No invoice, payment, ledger, stock movement or stock reservation is created by holding, listing, resuming or deleting.

## Owner request (2026-12-14)

The owner asked for a point-of-sale update and shared a reference screen. Phase A covers the point-of-sale menu and held orders. The owner explicitly chose branch-shared storage across devices (2026-12-14):
- a side menu inside the point of sale;
- held (parked) orders.

The other requests are separate phases, each designed and approved before it is built:
- B: credit sales with a due date and collection;
- C: sale to an employee;
- D: cashier switch with a PIN;
- E: a cash drawer per cashier and a work-shift schedule;
- F: settings and a staff sales competition;
- G: reports, then AI on top;
- H: customer-app orders with name, phone and pickup or delivery.

**Owner decisions recorded for those phases (2026-12-14):**

| Phase | Decision |
|---|---|
| Credit sales | Members only, with an optional part payment |
| Sale to an employee | Paid in cash, or on credit collected later; no salary deduction until the payroll design is approved |
| Cashier switch | A short PIN per cashier |
| Shifts | A cash drawer per cashier, and a work-shift schedule |

## Point-of-sale menu («قائمة نقطة البيع»)

A button in the point-of-sale header opens a side panel. It is labelled, closes on Escape or a click outside, and returns focus when it closes. It shows:
- «نقطة البيع» (current screen) and «الطلبات المعلقة», with the number of held orders in the current branch;
- «الطلبات», «المنتجات والتصنيفات» and «الصندوق», each only when the user may open that screen;
- the branch drawer state, only with `cash.session` (`GET /cash-sessions?open=true`): open with its opening float, or closed with a note that cash sales need an open drawer;
- the low-stock count, only with `stock.read` (`GET /inventory/low-stock`), linking to Products when allowed;
- the signed-in user's name.

Screens that do not exist yet, such as app orders, remaining payments and shift management, are not listed. That follows the rule of no dead buttons. They join the menu with their phases.

## Held orders («تعليق الطلب» / «الطلبات المعلقة»)

- «تعليق الطلب» sets the current cart aside: lines, customer, discount, payment method and reference. The cart is then cleared.
- A held order is not a sale: no invoice, payment, stock change or reservation exists, and nothing is sent to the server.
- Held orders are stored on the server in `pos_held_orders`, scoped to one branch, and visible to authorized `pos.sell` staff across that branch's devices. The server enforces a maximum of 20 active held orders per branch. Each records who held it and when.
- «استئناف» works only into an empty cart, and not while a sale attempt is unresolved. It reloads every product (`GET /catalog/products/{id}`):
  - the cart uses today's price;
  - products that are archived, hidden from the point of sale or from another branch are left out and named.
  The held order is then removed. The server prices the sale again when it is completed.
- «حذف» needs a second click («تأكيد الحذف»). Server deletion is atomic: if two devices try to resume or delete the same order, only one succeeds; the other must not load the cart.
- A list the server cannot load is reported, never shown as empty. A failed product check preserves the held order. After successful product checks, the server atomically deletes the order before the cart is restored.

**Owner decision:** shared across devices in the same branch. Branch isolation is enforced by the API; a staff member cannot list or delete another branch's held orders.

## Tests

- `frontend/src/features/store/PosWorkspace.test.tsx`, 8 test cases:
  - the menu lists only allowed screens and shows the drawer state and low-stock count;
  - nothing is requested without those permissions, and Escape closes the menu;
  - holding makes no server call;
  - resuming uses current prices;
  - unavailable products are left out and named;
  - resuming needs an empty cart, and deleting needs a confirmation;
  - an unreadable list is reported.
- `test/pos.e2e-spec.ts`: branch staff on separate authenticated sessions can see the same held order; users without `pos.sell` and users outside the branch are denied; concurrent deletes allow only one device to consume the order; holding leaves finance and stock unchanged.
- `test/ui/store-pos.spec.cjs`: the held cart is served by the API and resumed from the menu with no sale request.

## Screenshots (mocked data, mobile 390 px)

![Point-of-sale menu](assets/APP-007-pos-update-phase-a/pos-menu-mobile.png)
![Held orders](assets/APP-007-pos-update-phase-a/pos-held-mobile.png)
