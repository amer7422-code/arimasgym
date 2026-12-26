# SHIFT-SWAP-01: shift swaps and time permits

Owner's approval (2026-12-26): «ابنِ تبديل الورديات والأذونات», answering a message that offered it with new tables, in
code only. Pushing, merging and applying the migration to production each need their own yes.

## The page (`#/hr/requests`, Shifts and attendance > Shift requests)

- **My shifts and requests**: what a colleague asks of me, my shifts of the next four weeks with a button to swap one or
  ask for a permit in it, and what I asked before. Shifts of the last seven days are there too, for a permit that was not
  asked for in time.
- **Waiting**: for whoever approves swaps or permits, the branch's requests that wait. A manager also writes a permit for
  a staff member from here.
- **History**: the branch's requests of the last 90 days.

The page opens on the tab where something waits for the reader.

## A swap

1. A staff member chooses one of their coming shifts, then a colleague, and either one of the colleague's shifts in
   exchange or none (the colleague only covers it). The list shows only shifts that both can really work.
2. The colleague agrees or declines. They may step back until a manager decides.
3. A manager who is neither of the two approves or refuses. On approval the shifts change hands in the weekly planner at
   once.

- Approval checks everything again: both work at the branch that day, neither is on an approved leave, and neither has
  another shift at that time at any branch.
- A shift is in one open request at a time. A request ends by itself when a shift of it starts or the planner changes it,
  and says which.
- The colleague needs an account that has shift requests at the branch, because they have to answer.

## A permit

- Three kinds, each inside one planned shift: late arrival, early leave, and going out in the middle. A whole day away is
  a leave, not a permit.
- One's own waits for a manager. One that a manager writes for somebody else is approved at once. Nobody decides their
  own, and an approved one is cancelled only by a manager.
- It may be written from seven days after the shift to 62 days before it.
- **Attendance**: lateness is counted from the time an approved permit ends, and early leave from the time it starts. So
  whoever arrives half an hour after a permitted hour is half an hour late. Cancelling the permit counts the day again.
- It changes no worked hours and no pay.

## Linked to the rest

- **Weekly planner**: an approved swap changes it, and a button opens the page.
- **Attendance records**, **My attendance** and the **employee's file**: the day shows its permits, and the attendance
  download has a column for them. The late alert waits for the permitted time.
- **My attendance**: a card that opens the page.
- **Approvals center**: both kinds, with approve and refuse.
- **Bell**: what a colleague asks, what was answered in the last three days, and what waits for a manager. It says how
  many, never who is away or why.
- **Staff**: the page can be a person's default home page.
- **Staff app**: every step uses routes that a later staff app can call as they are.

## Permissions and settings

| Permission | Default roles |
|---|---|
| `hr.requests.create`: ask for one's own, answer a colleague | Owner, branch manager, receptionist, accountant, trainer |
| `hr.swaps.approve`: decide swaps | Owner, branch manager |
| `hr.permits.approve`: decide permits and write them for others | Owner, branch manager |
| `notify.shifts`: the bell's cards | Owner, branch manager, receptionist, accountant, trainer |

- Settings > Staff and permissions > Attendance and shifts, for each branch: the longest permit in minutes, permits a
  person a month (both empty for no limit), and how many hours before the shift a swap may still be asked for. They limit
  what staff ask for themselves, not what a manager writes.
- Settings > Staff and permissions > Customise shift requests: each kind of swap and permit can be switched off, the
  reason hidden, optional or required, and the history, the card and the planner's button hidden. The server refuses a
  kind that is switched off.

## Data and API

- Migration `20261226000000_shift_swap_01_swaps_permits`: tables `shift_swap_requests` and `time_permits`, three columns
  in `attendance_settings`, four permission rows, and `shifts` in the check of `staff_notification_preferences.kind`. No
  existing row changes; the rollback is at the top of the file.
- `/hr/shift-requests` (branch list, mine, colleagues), `/hr/shift-swaps`, `/hr/time-permits`.
- Audit `HR_SHIFT_SWAP_*` and `HR_TIME_PERMIT_*`, without the reason.

## Not built

- Swaps between two branches, or among three people.
- A permit that is taken off the pay or the leave balance: a money decision for the owner.
- Messages by WhatsApp to the colleague or the manager.

Tests: `src/hr/requests/shift-request-rules.spec.ts`, `src/hr/shift-math.spec.ts`, `test/shift-requests.e2e-spec.ts`,
`ShiftRequestsPage.test.tsx`, `AttendanceSettingsPanel.test.tsx`, `approvalTypes.test.ts`, `NotificationBell.test.tsx`.
Verification pending: no checks have been run yet.
