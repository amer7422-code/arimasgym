# HR-LEAVES-04 — Staff leave

Status: implemented in this PR. Owner approval 2026-12-17: "جهّز التصميم", then "ابنِ بهذا التصميم" for the phase 4
design and its three choices. Owner rule: every button and its dependencies must be linked across the app.

Owner's three choices:

1. Leave types and balances: annual leave 21 days a calendar year (paid), sick leave with no yearly limit but every
   day recorded (paid), unpaid leave with no balance. The owner can add types and change the days for everyone or for
   one employee. Whole days only, counted as calendar days.
2. Approved leave keeps planned shifts as they are; the day shows as leave, not absence; the planner warns before a
   shift is put on a leave day.
3. Paid or unpaid is a mark only. Any effect on pay waits for the payroll phase and its own approval.

## What changes

| Area | Behaviour |
|---|---|
| Leave (`#/hr/leaves`) | Requests filed at the branch with filters (status, dates), approve, refuse with a reason, cancel. Add leave for an employee (approved at once). Yearly balances of the branch's staff per type: allowance, approved, waiting, left. The owner edits an employee's own days and the leave types (name, colour, paid mark, default days, archive). |
| My attendance (`#/hr/attendance/me`) | The signed-in employee's balances for the year, their requests with a button to withdraw a waiting one, and a form to ask for leave. |
| Attendance records (`#/hr/attendance`) | A day of approved leave without a clock-in shows as "on leave" with its type, also on a day with no shift (at the branch where the leave was asked for). A count of leave days. |
| Weekly planner (`#/hr/shifts/planner`) | Leave days are marked on the person's cells; putting a shift on one asks for confirmation first. |
| Bell | `leaves.request_pending` (requests waiting at a branch), shown with `notify.leaves` and `hr.leaves.read`; it opens the leave screen. |

## Rules

- A request is whole calendar days from its first to its last day, inside one calendar year, from 62 days back to
  366 days ahead. The employee must work at the branch on the first day. Two waiting or approved requests of the same
  person never overlap.
- Balance per type and year: the employee's own days if the owner set them, else the type's default; a type with no
  default has no limit. A new request must fit what is left after approved and waiting days; an approval must fit
  what is left after approved days.
- One's own request waits. Someone with `hr.leaves.approve` at the branch approves or refuses it (a refusal needs a
  reason), never their own. Adding leave for someone else needs `hr.leaves.approve` and is approved at once.
- The employee may withdraw their own waiting request. Cancelling an approved leave, or someone else's request, needs
  `hr.leaves.approve`, never for one's own.
- The paid mark is copied to the request when it is made, so changing a type later never rewrites history. It changes
  no pay, invoice or ledger entry.
- Requests are never deleted. Every write is in the audit log: `HR_LEAVE_TYPE_CREATED`/`UPDATED`,
  `HR_LEAVE_REQUESTED`/`APPROVED`/`REJECTED`/`CANCELLED`, `HR_LEAVE_ALLOWANCE_SET`.

## Data

Migration `20261217210000_hr_leaves_04_leave`: type `LeaveRequestStatus`; tables `leave_types`, `leave_allowances`,
`leave_requests`; three leave types (annual 21 days paid, sick paid, unpaid); catalogue rows for the four codes; the
`staff_notification_preferences` kind check accepts `leaves`. No existing row changes. Rollback steps are in the
migration header.

## Not in this PR

- Any effect of leave on pay (payroll phase, needs its own approval).
- Half days and hours, carrying unused days into the next year, multi-step approval, attachments such as a doctor's
  note, and public holidays.
