# TRN-FILE-01: the trainer's file, schedule and monthly report

Owner's request (2027-01-01): «ابنِ ملف المدرب», answering a message that said the work adds new tables in code only.
Pushing, merging and applying the migration to production each need their own yes.

## The trainer's file (`#/hr/trainers/<user id>`, from a trainer's name on the trainers page)

- **File**: specialities (up to ten), a few lines about the trainer, and the year they started training others. A
  speciality already written in another file is offered, so that one is not written in two ways.
- **Certificates**: title, issuer, date and last day. Each says whether it is valid, ends within 60 days or has ended. The
  picture of a certificate stays in the staff documents (HR-PEOPLE-09); no file is stored here.
- **Load**: the same figures as the trainers page (TRN-TEAM-01), from the same code.

## Planning sessions (trainers page > Schedule, the trainer's file, the trainer's workspace, the member's file)

- A planned session belongs to a subscription and to the trainer that subscription names. It takes nothing from the
  package.
- It can repeat on the same day and time for up to 12 weeks. A week that does not fit is left out and named.
- It is refused in the past, on a closed day, outside the opening hours, while the trainer is on approved leave, when the
  trainer has another session or booking, when the member has another session, outside the subscription's dates, and when
  the package has fewer sessions left than are already planned.
- A planned session also makes the trainer busy for service bookings (SRV-02), and a booking makes them busy here.
- It can be moved or cancelled, with a reason for cancelling.

## Done and missed

- **Done**: a package that deducts on completion gives one trainer session, through the same step as the member's file
  (TRN-SESS-01): one record, one balance. A package whose sessions go at the door gives nothing more here.
- A session recorded from the member's file closes the planned one of that day. Taking a recorded session back puts the
  planned one back.
- **Missed**: takes nothing, and waits in the list of missed sessions until another time is planned for it. Each missed
  session has one such time; cancelling it puts the missed one back in the list.
- A planned session whose member moved to another trainer, or whose package was frozen or closed, says so and cannot be
  marked done as it is.

## Three more views on the trainers page

- **Today**: each trainer's members today: who came and when, what is planned, what was recorded.
- **Busy hours**: planned sessions and bookings by weekday and hour, with the busiest named. The number stands in each
  cell, so the colour is never the only sign.
- **Missed sessions**: of a period, those still waiting first.

## The monthly report

One month of one trainer: sessions recorded and taken back, members trained, planned, done, missed and cancelled, service
bookings, new subscriptions, renewals, how many of the subscriptions that ended were renewed, six months side by side, and
a line for each member. It prints, and is taken as a CSV file. It holds no money.

Renewals are counted apart only when the club marks them (Settings > subscriptions > renewals), or marked one of the month's
sales before turning that off (`renewalsMarked`). Otherwise the report says "subscriptions sold" and has no renewals figure,
so it never shows 0 renewals beside members who did renew. "Renewed after ending" looks at the subscriptions themselves and
is the same percent as in the trainer's target, never rounded up: 2 of 3 is 66%.

## Who sees and does what

| Permission | Level | Default roles |
|---|---|---|
| `trainer.profile.manage` (write files and certificates) | Branch | Owner |
| `trainer.schedule.manage` (plan, change, decide and reopen any trainer's sessions) | Branch | Owner, branch manager |
| `trainer.schedule.own` (plan, change and decide the sessions of the caller's own members) | Branch | Owner, trainer |

- Whoever already sees the trainers page (`subscription.edit` with `member.read`) reads every trainer of the branch.
- A trainer reads their own file, schedule, hours, missed sessions and report, and no one else's.
- The member's file shows that member's coming sessions to whoever reads members.
- Every view, button and optional field is a switch in Settings > Staff and permissions > Trainers page.
- The routes return what a staff app needs, each with what the caller may do.

## Data

Migration `20270101220000_trn_file_01_trainer_file`: `trainer_profiles`, `trainer_certificates`, `trainer_appointments`.
Additive; no existing row changes, and it can be rolled back by dropping the three tables. Merging two member files
(SMALL-01) moves the planned sessions with the subscriptions.

## Limits

- Marking a session done on a later day records it with that later day's date.
- A session that was recorded is taken back with its own reason (`service.reverse`), not from the schedule.
- Commissions were built later: COMM-01.
- Not built: reminders by WhatsApp, and booking a session from the members' app. Targets for trainers were built later:
  TRN-TARGETS-01.
