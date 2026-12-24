# SUB-RENEW-01: subscription settings, section 6 "التجديدات والعملاء العائدون"

Owner's task "إعدادات الاشتراكات" (Dec 24). After refunds and cancellations (SUB-CANCEL-01), the owner picked
"التجديد التلقائي", sent a reference screen of a renewals and returning-customers panel, and approved the
seven-point design ("اعتمد وابدأ"). Every new rule starts off, so selling stays exactly as it was: no sale is marked
as a renewal, no package has a returning price, and the dashboard shows no renewals card. The renewal list keeps
its 7 days.

## 1. The settings (Settings → Subscription settings → 6)

| Field | Default | Meaning |
|---|---|---|
| `renewAutoTag` | off | A sale to a member who had a subscription (not cancelled) of the same package type is marked `isRenewal`. A package with no type matches the same package. |
| `expiringWindowDays` | 7 | Moved here from the general section. The days ahead the expiring list, the bell alert and the dashboard card look (1 to 90; the reference used 60). |
| `renewDashboardCard` | off | A quick-action card on the dashboard with the subscriptions ending within those days and not yet renewed. It opens the expiring list. |
| `returningDays` | 0 | A member whose last subscription ended at least this many days ago is a returning customer; 0 turns the returning price off. |

The section saves only its own four fields through `PUT /subscription-settings` (`subscription.settings.manage`).
No new permission.

## 2. The returning price (package form)

Each package has an optional `returningPrice` in its own currency, below its price (a price at or above it is
refused with 400, and so is lowering the package price to or below it). It applies to new sales only.

At sale time (`POST /subscriptions`), when `returningDays > 0`, the member's last non-cancelled subscription ended
at least that many days ago (none runs today), the package has a returning price, and the sale's list price is in
the package currency and above the returning price:

- without a typed price, the sale is made at the returning price;
- staff without `discount.apply` may sell at the returning price, but not below it (403);
- the package's discount cap counts from the returning price;
- the subscription is marked `isReturning`.

A package change (SUB-CHANGE-01) is neither a renewal nor a returning sale. A branch's own price in another
currency leaves the returning price out.

## 3. Where it shows

- `GET /subscriptions/sale-quote?branchId&memberId&planId` (`subscription.sell`): `renewal`, `returning`,
  `daysSinceLastEnd`, `returningDays`, `listPrice`, `returningPrice`, `currency`. The sell form in the member
  profile uses it to show "عميل عائد" with the returning price, and a note that the sale will be marked as a renewal.
- The member profile's subscription cards show the badges "تجديد" and "عميل عائد".
- `GET /subscriptions/stats` adds `renewals` and `returning`. The subscriptions register shows "التجديدات",
  "الاشتراكات الجديدة" (total minus renewals) and "لعملاء عائدين" once either count is above 0.
- `GET /subscriptions/renewals-summary?branchId` (`subscription.expiring.manage`): `cardEnabled`, `withinDays`,
  `dueCount` (the expiring list's total for the default window, renewed members left out; 0 while the card is off).
  The dashboard card "التجديدات المستحقة" shows only while it is on.

## 4. Links to other features

- The bell alerts for subscriptions ending soon and ended stay in Settings → Communication and notifications →
  Notification centre (SET-NOTIFY-05).
- The WhatsApp messages before and after a subscription ends are the existing automations
  `SUBSCRIPTION_EXPIRING` and `SUBSCRIPTION_EXPIRED`; nothing new is sent.

## 5. Not built

A true automatic renewal that sells the next subscription and records it as debt on the member. It is a money
decision for the owner.

## 6. Data

Migration `20261224090000_sub_renew_01_returning`: `subscription_settings.renew_auto_tag`, `renew_dashboard_card`
(false), `returning_days` (0); `plans.returning_price` (nullable); `subscriptions.is_renewal`, `is_returning`
(false). Existing subscriptions stay unmarked.
