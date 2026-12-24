# SUB-START-01: subscription settings, section 8 "البداية وأول حضور"

Owner's task "إعدادات الاشتراكات" (Dec 24). After the approvals center (SUB-CANCEL-02), the owner sent the
reference list of subscription-settings sections and asked to finish all of them ("استمر في انهاء جميع اعدادات
الاشتراكات"), then sent the reference "سياسة بدء الاشتراك بأول حضور", which section 2 follows. Every new rule
starts off, so selling and the door behave exactly as before: a start any number of days ahead and up to 31 days
back, no package starting on the first attendance, no no-show follow-up.

## 1. The settings (Settings → Subscription settings → 8)

| Field | Default | Meaning |
|---|---|---|
| `startFutureMaxDays` | null | A start staff choose may be at most this many days ahead (0 to 365); null = no limit. A renewal the sale queues after the current subscription (no start day sent) is never refused for this. |
| `startPastMaxDays` | 31 | A start may be at most this many days back (0 to 31). 31 was the fixed limit before. |
| `firstVisitStart` | off | "بدء الاشتراكات عند أول حضور افتراضياً": packages that follow the policy start on the first attendance. |
| `firstVisitWaitDays` | 7 | "الحد الأقصى لانتظار أول حضور": days after the planned start (1 to 90). The last allowed day still counts. |
| `firstVisitLapse` | KEEP_ORIGINAL | "إذا لم يحضر العميل في الوقت المحدد": keep the planned dates, or START_LAST_DAY (start on the last allowed day). |
| `noShowFollowUp` | off | A call follow-up for the seller when the member has not come `noShowDays` after the start. |
| `noShowDays` | 3 | 1 to 60. |

The section saves only its own seven fields through `PUT /subscription-settings` (`subscription.settings.manage`).
A sale past the start limits needs the new permission `subscription.start.override` (BRANCH, owner only by
default; other roles get it from Roles). A package change keeps the dates it carries and is not checked.

## 2. Start on the first attendance

Each package has `firstVisitPolicy`: INHERIT (default, follows `firstVisitStart`), ON or OFF. Packages whose type is
one of the personal-training types (`ptPlanTypeIds`, the eligibility rules) do not inherit the policy: they keep
their scheduled start unless the package itself says ON. The seller can change the choice for one sale
(`startOnFirstVisit` on `POST /subscriptions` and on the add-member subscription). Any sale that starts today or later
may wait, including a renewal queued after the current subscription; a start in the past, or a package change, is
refused with 400.

The chosen start stays the planned start (`plannedStartDate`). While it waits (`awaitingFirstVisit`), the
subscription runs from the planned start to `firstVisitBy + runDays - 1`, where `firstVisitBy` is the planned start
plus `firstVisitWaitDays` (the last allowed day) and `runDays` the package days. The door lets the member in on
those dates. Then:

- the first allowed entry on it sets the real dates: from that day for `runDays` (the end moves by the same delay),
  records `firstVisitAt`, and audits `SUBSCRIPTION_FIRST_VISIT_STARTED`;
- if the member has not come by the last allowed day, the hourly sweep (`SubscriptionStartService`), from the next
  day, sets the dates by the policy the sale kept (`firstVisitLapse` on the subscription): the planned dates, or a
  start on the last allowed day. It audits `SUBSCRIPTION_AUTO_STARTED`.

Each subscription keeps a copy of its policy, so changing the settings later affects only new sales. Both only
shorten the dates, so they never overlap a subscription sold after it. While it waits, a subscription cannot be
frozen, transferred or changed (409); a cancel credits all its days, since none were used.

## 3. No-show follow-up

With `noShowFollowUp` on, the hourly sweep looks at active subscriptions that started between `noShowDays` and
`noShowDays + 14` days ago and that it has not settled. For each member with no allowed entry since the start, it
opens one CALL follow-up at the home branch, assigned to the seller, with a note naming the package and the days.
Each subscription is settled once (`noShowFollowUpAt`): a follow-up staff close stays closed, and a member who came
is not looked at again. The 14-day window keeps a newly turned-on rule from opening follow-ups for old sales.

## 4. Where it shows

- `GET /subscriptions/sale-quote` returns `start`: the settings default, this package's effective default, the
  waiting days, the policy when the member does not come, the limits, whether the caller may pass them, and today.
  The sell form limits the date picker, and offers "يبدأ من أول حضور" (checked by the package's effective default)
  for any start today or later; the chosen day stays the planned start.
- The member profile marks a waiting subscription "ينتظر أول حضور" with its last allowed day.
- The package form has "بدء الاشتراك بأول حضور": تتبع السياسة / مفعّلة / معطّلة.
- The member activity timeline names both starts.
- The follow-ups list shows the no-show calls.

## 5. Database (migration `20261224160000_sub_start_01_first_visit`)

- `subscription_settings`: the seven columns, with a check on their ranges and the policy values.
- `plans.first_visit_policy` ('INHERIT', with a check).
- `subscriptions`: `awaiting_first_visit`, `planned_start_date`, `first_visit_by`, `run_days`, `first_visit_lapse`,
  `first_visit_at`, `no_show_follow_up_at`, a check that a waiting subscription has its days and policy, and an
  index on (`awaiting_first_visit`, `first_visit_by`).
- `permission_catalog`: `subscription.start.override`.

Existing subscriptions keep their dates. The rollback is written at the top of the migration.

## 6. Not built

- A WhatsApp message on the first attendance or to a no-show (the follow-up covers the call for now).
- The add-member form uses the package's effective default; it has no checkbox of its own yet.
