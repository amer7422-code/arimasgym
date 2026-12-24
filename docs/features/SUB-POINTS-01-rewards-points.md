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

## 1. The settings (Settings → Subscription settings → 12)

| Field | Default | Meaning |
|---|---|---|
| `pointsEnabled` | off | The main switch. While off nobody earns or swaps points; balances stay as they are. |
| `pointsPerVisit` | 0 | Points for each allowed entry, once a day (0 to 1000). |
| `pointsPerFreeDay` | 100 | Points for one free day (1 to 100000). |
| `pointsExpiryDays` | 365 | Days points last (0 to 3650; 0 = never). |

Each package has `points` (0 to 100000) in the package form, copied with the package. The section saves only its own
four fields through `PUT /subscription-settings` (`subscription.settings.manage`). A discount paid with points on a
renewal or in the shop is shown as "later": it needs a value for a point in each branch currency.

## 2. Earning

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

## 4. Screens

- Settings → Subscription settings → 12 "المكافآت والنقاط": the switch, the visit points, the free-day price, the
  expiry days, a link to the packages, and notes on cancel, permissions and the invite reward (which stays free days).
- Package form: "نقاط المكافآت عند البيع".
- Member file: a points card with the balance, the free days it buys, the next points to end and the last changes.
  "استبدال" and "تعديل" show only with their permissions (`GET /members/:id/points`, `member.read`, says which).
  The card hides itself while points are off and the member never had any.

## 5. Permissions

`member.points.redeem` and `member.points.adjust` (BRANCH), owner only by default; other roles get them in Roles.

## 6. Rollback

The migration's comments list the drops: the table `member_point_entries`, the column `members.points_balance`, the
column `plans.points`, the four settings columns, and the two permission codes.
