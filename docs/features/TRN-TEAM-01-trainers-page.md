# TRN-TEAM-01: the trainers page

Batch «المدربون» of the readiness map (Dec 25), the part that needs no database change. Until now a manager saw a
trainer's members one file at a time, changed the trainer one subscription at a time, and had no list of sessions.

Human resources → «المدربون» (`#/hr/trainers`), for the branch chosen at the top.

| Part | What it holds |
| --- | --- |
| الأعضاء والعبء | each trainer's active subscriptions beside the most one trainer takes, their members in this branch, sessions left, and those ending within 7 days |
| بلا مدرب | subscriptions with trainer sessions left and no trainer |
| النقل | the ticked members move to another trainer, up to 200 at a time, with an optional reason |
| سجل الجلسات | each trainer session taken in the period, by the door or recorded as completed, and those taken back; CSV |
| مقارنة المدربين | sessions, different members, sessions taken back, new subscriptions and renewals per trainer (subscriptions sold, when the club does not mark renewals); CSV |

A member's name opens their file.

## Rules

- A member belongs to their home branch, so after a move between branches they show under the new one.
- The most members one trainer takes is the one in the subscription settings, which until now only guided the suggested
  trainer at a sale. It counts active subscriptions in every branch. Going past it here is asked about, not refused.
- A trainer who is no longer an active trainer in the branch stays on the list, marked, until their members are moved.
- Moving changes only who the trainer is. The new trainer must be an active trainer in the branch. A subscription made by
  a package change stays when the settings lock it. One that is no longer with the trainer it was picked from is skipped,
  so a second press moves nobody.
- Each moved subscription keeps its own line in the audit log, with the trainer before, the trainer after and the reason.
- A session recorded as completed keeps the trainer it was recorded under. One the door took keeps no trainer, so it shows
  under the subscription's trainer of today. The same holds for the subscriptions counted in the comparison.
- Sessions count for the branch they took place in. A period is at most 366 days, and the list shows the latest 1000.

## Permission and settings

- `subscription.edit` with `member.read`: the same permission that changes the trainer of one subscription. Owners and
  branch managers have it by default. No new permission and no database change.
- Settings → الموظفون والصلاحيات → تخصيص صفحة المدربين (`role.manage`): show or hide each part, the move and the
  download, for the whole club. Display only.

## API

`GET /trainers/load`, `/trainers/members?trainerId=`, `/trainers/sessions?from=&to=`, `/trainers/compare?from=&to=` and
`POST /trainers/move`, each with `branchId`. They answer any staff client the same way, so a staff app can use them later.

## Not built

- Specialities and certificates in a trainer's file, targets and commissions needed new tables. Built later: TRN-FILE-01,
  TRN-TARGETS-01 and COMM-01.
- A calendar of one trainer's sessions: a session is recorded when it is done, and bookings have their own page.

Tests: `src/subscriptions/trainers-desk.spec.ts`, `test/trainers-desk.e2e-spec.ts`, `TrainersPage.test.tsx`. Verification
pending: no checks have been run yet.
