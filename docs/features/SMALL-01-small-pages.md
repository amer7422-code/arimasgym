# SMALL-01: the small pages that were missing

Owner's approval (2027-01-01): «ابنِها بهذه القواعد», answering a message that listed the rules below and said that the
work adds tables in code only. Pushing, merging and applying the migration to production each need their own yes.

## Members entered twice (`#/club/duplicates`, Club > Review of duplicates)

- **Who looks entered twice**: the same identity number, phone, e-mail or name. A name counts only with two words or more
  and when the birth dates do not say otherwise. A value that more than five members share, such as a family phone, is no
  clue.
- "Two different people" takes a pair off the list for good.
- **Merging** shows first what moves, what stays and what stops it, then asks for a reason. It is not undone.
  - Subscriptions, points, bookings, follow-ups, workout plans, feedback and tasks move to the member who stays. Details
    the kept file lacks are filled from the other; what it has is never overwritten.
  - Payments, invoices, shop sales, visits and journal lines never change, so they stay on the old file. It is closed, is
    read only, and leads to the kept one. The kept member's file lists the files closed into it.
  - The old card still opens the door, for the member who stays.
- A merge is refused when the duplicate owes money or has credit, in any currency; when it is blocked; when one of the two
  is already merged; when the kept member is not active; when a transfer or cancel waits for an approval; and when both
  have subscriptions on the same days that the package policy does not allow side by side.

## Two subscriptions on the same days (the same page, second tab)

- Every member with two subscriptions that share days, with the days they share, whether both are of one type, and a way
  to the member's file. It only reads; ending one of them stays with the cancel and its own permission.

## The members list as a file (Club > Members > Export)

- The list as it is filtered on the screen, as CSV: number, name, phone, state, branch, joining date, last package, its
  dates and the points. The e-mail and the balance follow `member.contact.read` and `member.finance.read`.
- Each export is in the activity log, with the filters and the number of rows.

## Offers and coupons (`#/plans/offers`, Subscriptions > Offers and coupons)

- A code takes a percent or an amount off a package. It can have a first and a last day, a number of uses, a number of
  uses for one member, chosen packages and chosen branches.
- The code is typed in the sale of a subscription and while adding a member. The price, the first payment and the
  instalments follow it, and the sale checks it again, so its last use cannot be sold twice.
- It needs only the right to sell. It is not a discount that staff gave: those keep their own permission, limit and reason.
  Beside such a discount it works only when the coupon says so. Points come off after it.
- The ledger has the sale alone, at the price after the coupon. Nothing else is posted.
- A coupon that was used keeps its code and its discount and cannot be deleted; it can be turned off. Cancelling the sale
  gives the use back.

## Ways of paying (Settings > Finance > Payment methods)

- Cash, card, bank transfer and mobile wallet are each on or off for a branch. At least one stays on. A way that is not
  cash can ask for its reference number.
- Nothing saved means all four on and no number asked, as before.
- Every new payment from a member follows it: subscriptions, debts, bookings, paid freeze days and the shop. A refund goes
  back the way it came. Expenses, purchases, salaries and other income keep their own forms.

## The how-to library (`#/guides`, Human resources > How-to library)

- Articles and video links in sections, which the owner writes and every staff member reads and searches. A draft is seen
  only by whoever writes. A video is an `https` link; no file is stored.

## Permissions and settings

| Permission | Level | Default roles |
|---|---|---|
| `member.merge`: find, dismiss and merge duplicates | Branch | Owner |
| `member.export`: the members list as a file | Branch | Owner |
| `payment.methods.manage`: the ways of paying | Branch | Owner |
| `coupon.manage`: write coupons | Organization | Owner |
| `guide.manage`: write the library | Organization | Owner |

- Settings > the screen layouts of the offers, duplicates and guides pages: each part and button can be hidden.
- The offers page can be a person's default home page.
- Every route is usable by a later staff app as it is: the answers say which steps the caller may take.

## Data and API

- Migration `20270101180000_small_01_pages`: tables `coupons`, `payment_method_settings`, `guides` and
  `member_duplicate_dismissals`, four columns on `members`, three on `subscriptions`, and five permission rows. No
  existing row changes; the rollback is at the top of the file.
- `GET /members/duplicates`, `POST /members/duplicates/dismiss`, `GET /members/merge-preview`, `POST /members/merge`,
  `GET /members/subscription-overlaps`, `GET /members/export`.
- `GET|POST /coupons`, `PUT|DELETE /coupons/:id`, `POST /coupons/check`. `GET|PUT /payment-methods`.
  `GET|POST /guides`, `PUT|DELETE /guides/:id`.
- `POST /subscriptions` and the enrolment take `couponCode`. `GET /members` takes `includeMerged`.
- Audit: `MEMBER_MERGED`, `MEMBER_DUPLICATE_DISMISSED`, `MEMBERS_EXPORTED`, `COUPON_*`, `PAYMENT_METHODS_UPDATED`,
  `GUIDE_*`. Outbox: `member.merged`.

## Not built

- Undoing a merge, and merging a file that owes or has credit: settle it first.
- Coupons for the shop and for services, and coupons typed by members in their own app.
- Videos stored in the system.

Tests: `src/members/member-merge.rules.spec.ts`, `src/offers/coupon.rules.spec.ts`, `src/finance/payment-methods.spec.ts`,
`test/small-pages.e2e-spec.ts`, `paymentWays.test.tsx`, `OffersPage.test.tsx`, `GuidesPage.test.tsx`,
`DuplicatesPage.test.tsx`. Verification pending: none of them has run yet, and the screens were not looked at in a browser.
