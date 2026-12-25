# TRN-SESS-01: Completed trainer sessions

The owner asked on 2026-12-25 to start the trainer-session fix («ابدأ الإصلاح»), built so that a staff app can be added
later («مع امكانية اضافة تطبيق موظفين لاحقاً»).

## What was wrong

A package chooses when a trainer session is deducted: on every check-in, once per day on attendance, or when training is
completed. The last one is the default, and nothing recorded a completed session, so the balance of those packages
never went down.

## What it does now

- «اكتملت الجلسة» takes one session from the member's trainer sessions, after a question that shows the balance before and
  after. It is in the member's file (جلسات المدرب) and beside each member in the trainer's own page.
- A second session for the same subscription at a branch on the same day needs a second yes, because the desk and the
  trainer may both record the same session.
- A manager takes a wrong session back once, with a reason. The record stays, with who did each step.
- The member's file lists the last 30 sessions, with the ones the check-in took.

## Rules

- Only a package set to «عند اكتمال جلسة التدريب» can be recorded this way. The other two are still deducted at check-in and are
  refused here, so no session is taken twice.
- The subscription must be active today, cover the branch, have started (first-attendance start), and have trainer
  sessions left. Entry sessions left are not checked: the visit itself may have used the last one.
- A cancelled, transferred or changed subscription's balance does not change any more, so its sessions cannot be taken back.
- No money moves.

## Existing members

Nothing changes on release. No balance is recounted and no past session is deducted. A balance changes only when somebody
records a session. Past sessions that were never deducted stay in the balance until the owner decides otherwise.

## Who may do what

| Step | Permission | By default |
|---|---|---|
| Record for any member of the branch | `service.booking.complete` | Owner, manager, reception |
| Record for one's own members (the subscription's trainer) | `service.booking.own` | Trainer |
| Take back once, with a reason | `service.reverse` | Owner, manager |
| See the sessions | `member.read` | As the member's file |

No new permission: the three are the ones that complete a booking and take a used service back.

## Switches

- The package option decides when sessions are deducted.
- Settings > تخصيص شاشة الأعضاء hides or shows the button in the member's file.
- Settings > staff screens hides or shows the trainer's own page.
- Roles decide who has each permission.

## Data

No migration. `trainer_session_consumptions` is used as it stands:

- a completion: `source_type` `TRAINING_COMPLETED`, `source_reference` the subscription's trainer (a later commission report can
  count from it);
- a session taken back: a `REVERSAL` row whose `idempotency_key` is `reverse:<id>`, so a second one is impossible.

Who recorded or took back, and the reason, are in the audit log (`SUBSCRIPTION_TRAINER_SESSION_COMPLETED`,
`SUBSCRIPTION_TRAINER_SESSION_REVERSED`).

## API

- `GET /members/:id/trainer-sessions?branchId=`: balances, whether the reader may record, and the last sessions.
- `POST /subscriptions/:id/trainer-sessions` (`Idempotency-Key`): `branchId`, and `again: true` for a second session that day.
- `POST /trainer-sessions/:id/reverse`: `reason`.
- `GET /hr/trainer/me` gains `trainerSessions` and `sessionsByCompletion` for each member.

Refusals start with a code: `ALREADY_TODAY`, `NO_TRAINER_SESSIONS`, `DEDUCTED_AT_CHECK_IN`, `SUBSCRIPTION_FROZEN`,
`NO_VALID_SUBSCRIPTION`, `WAITING_FIRST_VISIT`, `BRANCH_NOT_ALLOWED`, `ALREADY_REVERSED`, `SUBSCRIPTION_CLOSED`.

## A staff app later

The rules are on the server, not in the screens. A staff app signs in with the same staff account, reads
`GET /hr/trainer/me`, and records with the same `POST`. A request sent twice with the same key is counted once. The staff
app itself is not part of this change.

## Rollback

Revert the code. Sessions already recorded stay deducted, and their rows stay in the table.

## Not built

- Trainer appointments (a session is recorded, not booked).
- Trainer commissions.
- A count of the packages whose past sessions were never deducted.
