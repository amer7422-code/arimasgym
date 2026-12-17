# HR-SHIFTS-03 — Shift templates, weekly planner, rotation and staff attendance

Status: implemented in this PR. Owner approval 2026-12-17: the phase 3 design with its three choices ("استمر", then
"نعم يمكنك الاستفادة من الصور" with 15 screenshots). Owner rule: every button and its dependencies must be linked
across the app.

Owner's three choices:

1. A staff member's own QR code, renewed every 60 seconds, scanned at the reception scanner; the kiosk may scan staff
   codes too, for attendance only.
2. No clock-in from a phone away from the club.
3. Grace of 10 minutes late and 10 minutes early leave, editable per branch; the week starts on Saturday.

## What changes

| Area | Behaviour |
|---|---|
| Shift templates (`#/hr/shifts`) | Cards per template: name, colour, start and end (an end at or before the start is a night shift ending the next day), break, strict or flexible, overtime counts or not, usual weekdays, paid hours of one shift and an estimate per person per week, how many people have it planned from today. Counts (total, assigned, unassigned, average length, night, flexible), search and filters. Buttons: assign (opens the planner with the template chosen), edit, duplicate, disable or enable, delete. Planned shifts keep their own copy, so editing or deleting a template never rewrites a planned day. |
| Weekly planner (`#/hr/shifts/planner`) | People who work at the branch that week, down the side; the week's days across, starting on the branch's first weekday. Pick cells, a whole row or a whole day, then apply a template (optionally replacing what is there) or clear. Each person's weekly hours and each day's coverage. The server refuses someone who does not work at the branch that day and a shift that overlaps one they have at another branch. |
| Rotation (`#/hr/shifts/rotation`) | A pattern of one to four weeks (a template or a day off per weekday) laid on chosen people from a start date for 1 to 12 weeks. It writes ordinary planned shifts, replacing what those people had at the branch on those days, after a confirmation. |
| Attendance records (`#/hr/attendance`) | Day rows per person, matched to planned shifts: shift and its times, first clock-in (on time or late), last clock-out, break, status (not started, not in yet, absent, on shift, no clock-out, no clock-in, present), late, early leave and overtime minutes, worked time, how each punch was taken. Counts, filters (dates, person, status, exceptions), CSV export of the rows shown, manual clock-in or clock-out now, corrections, and the corrections waiting for a decision. |
| My attendance (`#/hr/attendance/me`) | The signed-in staff member's code as a QR image that renews itself, and their last two weeks with a button to ask for a correction. Not shown to a kiosk-only account. |
| Reception | The member check-in box also reads `STF-` staff codes and records the person's clock-in or clock-out (a second scan within 2 minutes is not repeated). |
| Bell | `attendance.late_today` (people late on a strict shift today, per branch) and `attendance.correction_pending` (corrections waiting, per branch), shown with `notify.attendance` and `hr.attendance.read`; both open the attendance records. |
| Settings | Late grace, early-leave grace and the first weekday per branch (`GET`/`PUT /hr/shifts/settings`). |

## Rules

- Late and early leave count only on strict shifts and only beyond the grace; the minutes shown are the full minutes.
  Overtime counts only where the template allows it. Worked time is paired clock-in to clock-out minus the break.
- A punch belongs to the planned shift whose window (4 hours before the start to 6 hours after the end) it falls in;
  punches with no shift are grouped by the branch's local day.
- A staff code is `STF-` plus a signed payload (employee profile, expiry), valid for 60 seconds, signed with a key
  derived from the access-token secret. Scanning needs `hr.attendance.scan` and the person must work at the branch
  that day.
- A manager records a clock-in or clock-out only at the moment (`hr.attendance.record`), never their own.
- Anything in the past is a correction: add a missing punch, move a punch, or cancel a wrong one, with a reason, up to
  62 days back and never in the future. One's own correction, and one asked by someone with `hr.attendance.record`
  only, waits; `hr.attendance.correct` applies it at once for someone else and approves or rejects waiting ones.
  Nobody decides about their own record. A moved or cancelled punch is kept, marked void, and the new one has the
  source CORRECTION.
- Every write is in the audit log: `HR_SHIFT_TEMPLATE_CREATED`/`UPDATED`/`DELETED`, `HR_SHIFTS_ASSIGNED`,
  `HR_SHIFTS_CLEARED`, `HR_SHIFT_ROTATION_GENERATED`, `HR_ATTENDANCE_SETTINGS_UPDATED`, `HR_ATTENDANCE_RECORDED`,
  `HR_ATTENDANCE_CORRECTION_REQUESTED`/`APPROVED`/`REJECTED`.
- Member check-ins are untouched: staff attendance has its own tables and never creates an access decision.

## Data

Migration `20261217200000_hr_shifts_03_attendance`: types `ShiftKind`, `AttendanceEventType`, `AttendanceSource`,
`AttendanceCorrectionAction`, `AttendanceCorrectionStatus`; tables `shift_templates`, `employee_shifts`,
`employee_attendance_events`, `employee_attendance_corrections`, `attendance_settings`; catalogue rows for the seven
codes; the `staff_notification_preferences` kind check accepts `attendance`. No existing row changes. Rollback steps
are in the migration header.

## Not in this PR

- A cost estimate per shift or week (the screenshots show one in SDG). It touches money and needs its own approval.
- Coverage targets per day, schedule approval, automatic clock-out at the end of a shift, sync with a fingerprint
  device (ZKTeco K40 import comes later), saved rotation definitions (a rotation is applied, then edited in the planner),
  a month calendar view, and approved leave in the attendance rows (phase 4).
