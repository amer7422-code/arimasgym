# SUB-POINTS-01: subscription settings, section 12 "المكافآت والنقاط"

Owner's task "إعدادات الاشتراكات" (Dec 24). Points touch money, so the seven decisions were put to the owner first,
and the owner approved them as proposed ("ابنِها بالاقتراحات"):

1. Points buy free days only, not a money discount, because branches sell in different currencies.
2. A package sale above 0 earns that package's points (set per package, 0 on every package at release).
3. An allowed visit earns the visit points, once a local day (0 at release).
4. 100 points buy one free day on the member's current subscription.
5. Points last 365 days from the day they are earned (0 = they never end); the points that end first are used first.
6. Cancelling a subscription takes back what is left of that sale's points; no balance goes below 0.
7. Swapping points and changing them by hand each have their own permission, the owner's alone at first.

Everything starts off, so nobody earns anything until the owner turns the section on.

The owner then sent a reference picture, «إعدادات نظام النقاط التلقائية», and chose «طابق الصورة». The section now
follows it: the main switch, «الأيام المتبقية قبل نهاية الاشتراك» (7), three switches under «خيارات تطبيق النقاط»,
«استبدال خصم النقاط بالسعر» (rates per currency) and «تعيين النقاط حسب الحزمة» (packages and their points). This
changes decision 1: points can now also come off a price, beside the free days. The two switches named after
reminders were read this way, and the owner was told: «عند إرسال التذكيرات» adds the member's points to the renewal
reminders, and «عند إرسال التذكيرات لصديق» gives the inviter points when the friend first pays.

## 1. The settings (Settings → Subscription settings → 12)

| Field | Default | Meaning |
|---|---|---|
| `pointsEnabled` | off | The main switch. While off nobody earns or swaps points; balances stay as they are. |
| `pointsPerVisit` | 0 | Points for each allowed entry, once a day (0 to 1000). |
| `pointsPerFreeDay` | 100 | Points for one free day (1 to 100000). |
| `pointsExpiryDays` | 365 | Days points last (0 to 3650; 0 = never). |
| `pointsRenewalEnabled` | off | «تطبيق النقاط عند تجديد الاشتراكات»: a renewal earns the package points. |
| `pointsRenewalDays` | 7 | «الأيام المتبقية قبل نهاية الاشتراك»: a renewal earns only with this many days or fewer left on the member's running or coming subscription of the same type (0 to 90; 0 = any time). |
| `pointsReminderEnabled` | off | «تطبيق النقاط عند إرسال التذكيرات»: the WhatsApp reminders before and after a subscription ends add a line with the balance and the free days it buys (only when the balance is above 0). |
| `pointsInviteEnabled` | off | «تطبيق النقاط عند إرسال التذكيرات لصديق»: the inviter earns `pointsPerInvite` when the friend buys a first paid subscription, beside the free days of «دعوة صديق». |
| `pointsPerInvite` | 100 | 1 to 100000. |

Each package has `points` (0 to 100000) in the package form, copied with the package. The section saves only its own
four fields through `PUT /subscription-settings` (`subscription.settings.manage`). A discount paid with points on a
renewal or in the shop is shown as "later": it needs a value for a point in each branch currency.

## 2. Earning

- **Renewal**: a sale while the member has a running or coming subscription of the same package type (or any type,
  when package types may not run together) is a renewal. It earns only with `pointsRenewalEnabled`, and only within
  `pointsRenewalDays` of that subscription's end. A first sale, or a sale after the last one ended, always earns.
- **Invitation**: see `pointsInviteEnabled`. Once a friend; the points stay when the friend's subscription is cancelled.
- **Sale**: a new subscription (sale, add-member, renewal) whose package has points and whose final price is above 0
  earns them, whether it is paid now, in instalments or left as debt, in the member's home branch, linked to the subscription. A package change earns nothing. An instalment
  sale earns the full points on the day of the sale.
- **Visit**: an allowed entry (result ALLOWED, reason OK) earns the visit points. A unique index on
  `(member_id, earned_on)` for VISIT lines keeps it to one a local day, even when two entries race.
- **By hand**: `POST /members/:id/points/adjust` with `points` (−100000 to 100000, not 0) and a `reason` (3 to 300
  letters), permission `member.points.adjust`. Taking away more than the balance is refused with 409.

## 3. Using and ending

- `POST /members/:id/points/redeem` with `days` (1 to 365), permission `member.points.redeem`. It costs
  `days × pointsPerFreeDay` (409 when the balance is short or points are off). The days go on the end of the member's
  latest subscription that is running today (ACTIVE, not waiting for a first visit); with none it is refused with 409.
  It audits `MEMBER_POINTS_REDEEMED` and sends the outbox event `membership.points.redeemed`.
- Spending takes from the lines that end first, then the oldest. Each spend writes one negative line.
- An hourly sweep (`MemberPointsExpiryService`) ends lines whose last day has passed, in each member's home-branch
  time zone, and writes one EXPIRE line per member. A redeem or a change by hand also ends due points first.
- Cancelling a subscription takes back the unspent points of its sale (one REVERSE line, audit
  `MEMBER_POINTS_REVERSED`).

The balance sits on `members.points_balance` (never below 0, checked by the database), and every change is a line in
`member_point_entries` (`kind`: SALE, VISIT, ADJUST, REDEEM, EXPIRE, REVERSE). The member's row is locked while points
move, so two spends of the same points cannot both pass.

## 4. Points off a price

`point_discount_rates` holds "N points = an amount" for one currency (`/subscription-settings/point-rates`, GET, POST,
PATCH, DELETE, permission `subscription.settings.manage`). One rate a currency is active; turning one on turns the
others of that currency off. `POST /subscriptions` takes `pointsUsed`: the points come off the price at the active rate
of the sale's currency, worth `pointsUsed × amount ÷ points`, rounded down to the cent. It needs
`member.points.redeem`, points on, a rate for that currency, enough points (409 otherwise) and a value no higher than the
price. It is not a staff discount: the discount permission, cap and reason count the price before the points. A package
change and an instalment sale in the screen do not offer it. The subscription keeps `points_used` and `points_discount`,
the history shows a DISCOUNT line, and a cancel gives the points back (RETURN, kept from that day; audit
`MEMBER_POINTS_RETURNED`). The invoice shows the lower price against the package price.

## 5. Screens

- Settings → Subscription settings → 12 "المكافآت والنقاط", in the order of the picture: the main switch, the days
  before the end, the three switches (with the points per invitation), the visit points, free-day price and expiry,
  Save, then the rates table (amount, currency, points, add; status, turn on or off, delete) and the packages table
  (choose a package and its points, add; name, price, points, status, edit, remove). Rates and package points save
  at once.
- Sale form on the member's file: «خصم بالنقاط», with the balance, the rate and the discount, when points are on, the
  reader may use them, the member has some and the sale's currency has a rate.
- Package form: "نقاط المكافآت عند البيع".
- Member file: a points card with the balance, the free days it buys, the next points to end and the last changes.
  "استبدال" and "تعديل" show only with their permissions (`GET /members/:id/points`, `member.read`, says which).
  The card hides itself while points are off and the member never had any.

## 6. Permissions

`member.points.redeem` and `member.points.adjust` (BRANCH), owner only by default; other roles get them in Roles.

## 7. Rollback

The migration's comments list the drops: the tables `member_point_entries` and `point_discount_rates`, the columns
`members.points_balance`, `plans.points`, `subscriptions.points_used` and `subscriptions.points_discount`, the nine
settings columns, and the two permission codes.
