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
- A held order is not a sale: it is sent to the branch-scoped held-order API, but creates no invoice, payment, ledger entry, stock movement or reservation.
- Held orders are stored on the server in `pos_held_orders`, scoped to one branch, and visible to authorized `pos.sell` staff across that branch's devices. The server enforces a maximum of 20 active held orders per branch. Each records who held it and when.
- «استئناف» works only into an empty cart, and not while a sale attempt or another held-order recovery is unresolved. The browser first persists a random claim token in local storage, scoped to the branch and signed-in cashier, then calls `POST /pos/held-orders/{id}/claim`. The server grants a two-minute lease to one authenticated cashier/device; the same cashier can retry with the same token to renew/recover the lease. A different device cannot take an unexpired claim.
- After a successful claim, the browser reloads every product (`GET /catalog/products/{id}`):
  - the cart uses today's price;
  - products that are archived, hidden from the point of sale, from another branch, priced in another currency, or currently out of stock are left out and named;
  - if none of its products can be sold now, the order is not restored or confirmed. The cashier is told why, the active recovery is dropped, and the held order stays on the list until a cashier deletes it on purpose (review on 73a1152). The browser keeps that cashier's claim token, in memory and in local storage (`arimas.pos.unresumed-claims:{branch}:{cashier}`, dropped after ten minutes), so «حذف» or «استئناف» works at once instead of after the two-minute lease, also after a reload or a closed tab: the server lets the cashier holding an unexpired, unconfirmed claim delete the order with that token, and still refuses everyone else (reviews on e69c5f1 and a7590ba). A delete or a new resume of that order removes the stored token. If storage refuses the token, the recovery record is kept as its durable copy instead of being cleared: the tab stops treating the order as an active recovery, a delete there still sends the claim token and then drops the record, and a reload reclaims the order with the same token (review on 5d7d219). An empty restored cart is never treated as one the cashier cleared.
- The browser restores the cart but does **not** yet unlock sale completion. It then calls `POST /pos/held-orders/{id}/confirm`. Only after the server confirms does the browser allow sale completion. The local recovery token remains until the cashier completes the sale or explicitly clears the cart; this also recovers the cart if the tab closes after confirmation but before sale completion. The sale request carries the held-order ID and claim token; the sale stores that source held-order ID uniquely, and idempotency replay must match it. The server marks the tombstone SOLD in the same database transaction as the sale. Explicitly clearing a recovered cart marks it DISCARDED on the server before the local token is removed. While this recovery token is active, the restored cart cannot be parked as a second held order; the cashier must complete the sale or clear the cart first. Confirmation is idempotent for the same cashier and token; a retry after a lost response succeeds without consuming a different order.
- If the browser closes or loses the network after claiming/restoring, the local token remains. On the next load in the same browser profile/device, the same cashier automatically reclaims the same order (or reads its consumed tombstone), revalidates its products and retries confirmation. The recovery tombstone remains visible to authorized staff in the same branch after confirmation and is labelled «قابل للاسترداد من جهاز آخر»; manual delete is hidden for this state until the cashier resumes and clears it. Once the two-minute claim lease expires, another device can claim it with its own token, revalidate current product data, restore it and confirm again. The lease still prevents simultaneous restores. An unresolved sale attempt takes precedence over held-order recovery and is resolved with its original idempotency key first. If confirmation is still unresolved, the cart remains blocked from sale and the cashier gets an explicit retry action. A lease expires after two minutes if the device disappears before restoring; another device may then claim it.
- A confirmed but not finalized record is retained as a branch-visible recovery tombstone for up to 30 days (cleaned opportunistically when held orders are listed or created). It remains available across devices and does not count toward the branch's 20 active-order limit. A sale finalizes it as SOLD; an explicit cart discard finalizes it as DISCARDED. Finalized records are excluded from recovery candidates.
- «حذف» needs a second click («تأكيد الحذف»). An active resume claim prevents manual deletion. A confirmed recovery tombstone is not directly deletable from the list; it must be claimed/resumed and then explicitly cleared, which finalizes it as DISCARDED.
- **A hold is never duplicated by a retry (owner request, 2026-12-14).** Before sending, the browser writes the request — its id and its content (lines, member, discount, method, reference) — to local storage, scoped to the branch and signed-in cashier (`arimas.pos.pending-hold:{branch}:{cashier}`). If writing fails, nothing is sent. If the answer is lost (network failure or 5xx), the cart stays, the request stays, and the cashier is told the order may already be saved and to press «تعليق الطلب» again; the next attempt resends the **same id and content**, including after a page reload. The server returns the order it already saved for the same id and cashier, and refuses the same id with a different cart (409). If the cashier changed the cart in between, the earlier request is settled first with its own id, then the new cart gets a new id. A 4xx answer means nothing was saved, so the stored request is dropped.
- **Member details need `member.read` (owner request, 2026-12-14).** List, claim and create responses show a held order's member number and name only to a caller holding `member.read` in that branch. Anyone else gets `{ id: null, memberNo: null, fullName: null, hidden: true }`: they see that a member is attached («عضو مرتبط (البيانات مخفية…)») without seeing who it is, and never receive the member's id (review on 73a1152). The resumed sale stays linked to that member: the browser sends `keepHeldMember: true` with the held-order id instead of a member id, and the server takes the member from the held order inside the sale transaction (sending both `memberId` and `keepHeldMember` is refused). Idempotent replay resolves the member the same way. Every role that holds `pos.sell` today also holds `member.read`; this protects custom roles later (SEC-RBAC-01).
- A list the server cannot load is reported, never shown as empty. A failed product check preserves the held order and its claim token for a safe retry. Claiming, restoring, confirming or deleting a held order creates no sale, invoice, payment, ledger movement, stock movement or stock reservation.

**Owner decision:** shared across devices in the same branch. Branch isolation is enforced by the API; a staff member cannot list or delete another branch's held orders.

## Tests

- `frontend/src/features/store/PosWorkspace.test.tsx`, including claim/confirm recovery after a lost confirmation response and page reload:
  - the menu lists only allowed screens and shows the drawer state and low-stock count;
  - nothing is requested without those permissions, and Escape closes the menu;
  - holding writes a shared held-order record but makes no sale request or financial/inventory change;
  - resuming uses current prices;
  - unavailable products are left out and named;
  - resuming needs an empty cart, and deleting needs a confirmation;
  - a server list failure is reported without showing an empty list;
  - a hold whose response is lost after the server saved it is resent with the same id and content, leaving one order; the same after a page reload with a different cart; a 4xx refusal drops the stored request;
  - a hidden member is shown as attached without details, in the list and after resuming.
- `src/pos/held-order-member-privacy.spec.ts`: list and claim hide the member number and name without `member.read` in the branch (including `member.read` held only in another branch) and show them with it.
- `test/pos.e2e-spec.ts`, added: a retried hold with the same id and content returns the saved order without a second record; the same id with a different cart is refused (409).
- `test/pos.e2e-spec.ts`: branch staff on separate authenticated sessions can see the same held order; users without `pos.sell` and users outside the branch are denied; only one device can hold a live claim; confirmed tombstones are recoverable after lease expiry; sale finalization is atomic; explicit discard is terminal; active claims block manual deletion; holding/claiming/confirming/discarding leave finance and stock unchanged.
- `test/ui/store-pos.spec.cjs`: the held cart is served by the API and resumed from the menu with no sale request.

## Screenshots (mocked data, mobile 390 px)

![Point-of-sale menu](assets/APP-007-pos-update-phase-a/pos-menu-mobile.png)
![Held orders](assets/APP-007-pos-update-phase-a/pos-held-mobile.png)
