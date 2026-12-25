# PKG-DAYS-01: attendance-day limits on packages

Owner's request (Dec 25): «امكانية تحديد عدد ايام الحضور». They approved building it, with its database fields, on the
same day («ابنِ عدد أيام الحضور»). Merging and applying the migration to production still need their own yes.

## 1. What it adds

A package may set how many days a member attends, each day counted once however many times they enter:

| Period | Largest limit | Counted from |
|---|---|---|
| `WEEK` | 7 | each 7 days from the subscription's start date |
| `MONTH` | 31 | each month from the subscription's start date (a start on the 31st stays inside shorter months) |
| `SUBSCRIPTION` | the package's duration | the whole subscription |

It is separate from the two rules that already exist: `sessions` (total entries, one per entry) and `attendanceDays`
(which weekdays are allowed). They can be used together.

- **Package form** (create, edit, duplicate): a switch «تحديد عدد أيام الحضور», then the number and the period. Off for
  every existing package. Editing applies to new sales only.
- **Sale, package change, import**: the limit is copied to the subscription. Existing subscriptions have none.
- **Door**: after the allowed day and time, before the entry sessions. When the days are used, the answer is DENIED with
  `VISIT_DAYS_USED`. A member who already entered today may come back: the day is counted. With two valid subscriptions,
  one whose days are used is skipped for the other.
- **Shown** on the package card and details, the member's file, the reception scan result and the member app profile
  (`visitDays`: limit, used, left, and the day the count renews).
- **Transfer**: a weekly or monthly limit goes over as it is and counts from the receiver's own start; of a limit over
  the whole subscription only the unused days go over.

## 2. Switches and permissions

- Settings > Subscription settings > 9. Package policy: «عدد أيام الحضور في الباقات» (`visitDaysEnabled`, on). Off, the
  package form hides the field and nobody is counted or stopped; stored limits stay for when it is on again. Staff who
  may not read the subscription settings still see the field in the package form.
- Setting a limit needs `plan.manage`, like the rest of the package. No new permission.

## 3. Database (migration `20261225030000_pkg_days_01_attendance_days`)

- `plans.visit_days_limit`, `plans.visit_days_period`; the same two on `subscriptions` (0 allowed there, for a transfer
  whose days are all used). Both null means no limit. Check constraints keep them together.
- `subscription_settings.visit_days_enabled` (true).
- `AccessReason` value `VISIT_DAYS_USED`.
- Index on `access_decisions (subscription_id, decided_at)`.

Additive: no existing row changes meaning. The rollback is written at the top of the migration; the enum value cannot be
dropped in place. The index is built inside the migration and holds writes to `access_decisions` while it is built.
Production needs a fresh Neon backup branch first, and the backup slots are full.

## 4. Known limits

- Entries before an import are not known, so an imported subscription starts its count at zero.
- Freezing does not move the weeks and months; they keep running from the start date.
- Taking back a wrong check-in does not exist in the app yet, so a wrong entry keeps its day.

## 5. Tests

`src/entitlements/visit-days.spec.ts`, `src/entitlements/evaluate.spec.ts`, `test/attendance-days.e2e-spec.ts`,
`frontend/src/shared/visitDays.test.ts`, `PlanPolicySettingsPanel.test.tsx`, `PackagesPage.test.tsx`. Verification
pending: none of them has been run yet.
