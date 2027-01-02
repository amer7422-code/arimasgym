# POINTS-01: performance points and badges for the staff

Owner's choice (2027-01-02): «2. و 3.», from a plan that described this one as two pages for performance points and badges
without money, built in code only. Pushing, merging and applying the migration to production each need their own yes.

## The page (`#/hr/points`, Staff > Points and badges)

- One month at a time, for the branch in view. **Team points**: everybody who works there, their place, their total, what it
  came from and their badges, with the details of each and a download. **My points**: one's own month. **Badges**: every
  badge, how it is earned and who holds it.
- The staff see each other's places only once the owner shows the ranking in Settings, and then only totals and badges.
- Everything is off until the owner presses "Start the points".

## What counts

| What | First value | Counted from |
|---|---|---|
| A working day on time | 2 | A planned shift attended without being late, as the attendance page has it |
| A task done in time | 3 | A team task from somebody else, finished by its day. One's own tasks never count |
| A monthly target reached | 30 | The sales target and the trainer's target, each on its own |
| The best monthly review | 25 | The shared review's average out of 5; a lower one gives its share |

- The owner changes the values for the whole club, from the first of the running month. A month that is over keeps the
  values it was counted with. Zero switches a line off.
- There are no minus points. A day with no planned shift gives none, since nobody can be late for it.
- Nothing that was counted is stored: a corrected attendance or a task that is opened again changes the points with it.

## Badges

- **Earned**, once the month is over: always on time (10 planned days or more, never late, never absent), gets it done (5
  tasks or more in time and none missed), on target, outstanding review (4.5 or more).
- **Given** by a manager with a written reason and 0 to 50 points: team spirit, care for members, initiative, special
  thanks. Each once a month for one person, never for oneself. It can be taken back in the same month.

## Linked to the rest

- **My attendance** and the **employee's file**: the running month and the one before, with the last six months.
- **Bell**: one's own new badge for seven days, without saying which; and in the first seven days of a month, that the month
  before is complete. They come with the alerts of the reviews, under the same switch in Roles.
- **Staff**: the page can be a person's default home page. **Activity log**: each change of the values and each badge.
- **Staff app**: a later one needs only `GET /hr/points` and `GET /hr/points/one`.

## Permissions and settings

| Permission | Default roles |
|---|---|
| `hr.points.own`: one's own points and badges | Owner, branch manager, receptionist, accountant, trainer |
| `hr.points.read`: the branch's, the points of reviews included | Owner, branch manager |
| `hr.points.give`: give a badge and take it back | Owner, branch manager |
| `hr.points.rules`: start, stop and value the points | Owner |

Settings > Staff and access > Customise points and badges: giving badges, the download, the badges, the last six months, the
two cards, and the ranking for the staff (hidden at first).

## Data and API

- Migration `20270102080000_points_01_staff_points`: tables `staff_point_rules` and `staff_point_awards` and four permission
  rows. No existing row changes; the rollback is at the top of the file.
- `GET /hr/points`, `/hr/points/one`, `/hr/points/rules`; `PUT /hr/points/rules`; `POST /hr/points/awards`,
  `/hr/points/awards/:id/cancel`.

## Not built

- Money: points change no salary and buy nothing. That is a money decision for the owner.
- Points taken away for lateness or a missed task.
- Points for members, which are SUB-POINTS-01.

Tests: `src/hr/points/points.rules.spec.ts`, `test/staff-points.e2e-spec.ts`, `StaffPointsPage.test.tsx`,
`NotificationBell.test.tsx`. They run in CI. Nobody has looked at the screens in a browser yet.
