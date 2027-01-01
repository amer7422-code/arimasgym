# TASKS-01: team tasks

Owner's approval (2026-12-25): «ابنِ مهام الفريق», answering a message that offered it with new tables, in code only.
Pushing, merging and applying the migration to production each need their own yes.

## The page (`#/hr/tasks`, Shifts and attendance > Team tasks)

- **A task**: what to do, details, who does it, the day to finish by, normal or urgent, whether it comes back every day,
  week or month, and up to 30 steps to tick.
- **List**: mine, waiting to be taken, open, closed or all, under the headings overdue, today, next seven days, later and
  no day. The tick beside a task finishes it. Search by number, words or steps; filters by staff member, day, priority and
  repeating; download as CSV.
  On a phone the tasks come first: the extra filters open with a button and the figures sit under the list.
- **One task**: its steps, who has it, what it is about, notes, and everything that happened to it.
- **Figures**: open, due today, overdue, waiting to be taken and done in 7 days. Whoever does not see the branch's list
  reads their own.
- **The team**: for each staff member what is open and overdue now, what they finished in the last 30 days and how much of
  it by its day.

## Linked to the rest

- **Member's file** and **complaints and suggestions**: their tasks, and a button that writes one about them.
- **Dashboard**: "New task" in the quick add button.
- **Bell**: what somebody gave me, what is due by today, and for whoever sees the branch's list what passed its day. The
  red count on the page's icon follows.
- **Staff**: the page can be a person's default home page.
- **Staff app**: every step uses routes that a later staff app can call as they are.

## Rules

- A task that nobody has belongs to the whole team: everybody with this section at the branch sees it, and whoever starts
  it, ticks a step or finishes it takes it.
- Without `task.manage` a person writes tasks for themselves or for the team, and changes or cancels what they wrote until
  somebody else has it. Giving a task to another person needs `task.manage`.
- A task goes only to active staff of the branch whose role has team tasks.
- Cancelling needs a reason and stops the repeating. No task is deleted.
- Finishing a repeating task writes the next one, once, with the same words, steps and person. Its day is the next one
  that has not passed, so a week away leaves one task and not seven. A task of the 31st falls on the last day of a shorter
  month and goes back to the 31st after it. Whoever left the branch does not get the next one; it waits for the team.
- Finishing with steps left asks first. The settings can forbid it.
- A complaint's own rule holds here: whoever may not see the case does not learn its number from the task, and the staff
  member it is about cannot be given a task on it.
- The bell and the activity log say how many and what changed, never the words of a task.

## Permissions and settings

| Permission | Default roles |
|---|---|
| `task.create`: write tasks, work on one's own and take what nobody has | Owner, branch manager, receptionist, accountant, trainer |
| `task.read`: the branch's list, figures and comparison | Owner, branch manager |
| `task.manage`: give, change, cancel and reopen any task | Owner, branch manager |
| `notify.tasks`: the bell's cards | Owner, branch manager, receptionist, accountant, trainer |

Settings > Staff and permissions > Customise team tasks: the details, the staff member and the day can each be hidden,
optional or required; repeating, steps, the member, every button and every part of the page can be hidden.

## Data and API

- Migration `20261225200000_tasks_01_team_tasks`: tables `staff_tasks`, `staff_task_steps` and `staff_task_events`, four
  permission rows, and `tasks` in the check of `staff_notification_preferences.kind`. No existing row changes; the
  rollback is at the top of the file.
- `/tasks` (list, write, figures, staff, one task, change, assign, notes, status, steps).
- Audit `TASK_*`; events `team.task.created`, `.assigned` and `.status_changed`.
- `src/auth/branch-staff.ts` is now the one list of a branch's staff that leads, complaints and tasks choose from.

## Not built

- Tasks that the app writes by itself, for example from a low stock or a late follow-up.
- Files on a task, one task for several people, and messages by WhatsApp.
- Leads keep their own follow-ups and are not linked here.

Tests: `src/team-tasks/tasks.rules.spec.ts`, `test/tasks.e2e-spec.ts`, `TasksPage.test.tsx`, `NotificationBell.test.tsx`,
`QuickAddMenu.test.tsx`. Verification pending: no checks have been run yet.
