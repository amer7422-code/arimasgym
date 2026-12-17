# HR-ENROLL-07: add an existing account to HR

Status: Owner-approved direction ("ابنِ الزر", 2026-12-17). Frontend only. No migration and no new route.

## Problem
Before this change, an account entered HR only when it was created: the add-staff screen has a switch for it. An account that already existed had no way into HR from the screens. Without an HR record it was left out of attendance, shifts, leave and payroll.

## Behavior
- The staff list's employee panel shows an **Add to HR** form when all of these hold:
  - the account is active and has no employee profile;
  - the reader holds `hr.employee.manage`;
  - the account works, not as a kiosk, in at least one branch the reader can act in.
- The form asks for the job title, start date and branch. Branch choices are the account's non-kiosk branches. An all-branches assignment allows every branch the reader can act in.
- Saving calls the existing `POST /hr/employees` with `userId`. In one transaction, the server creates the profile, the first employment period and the main workplace, and writes the audit entry and the outbox event `hr.employee.created`. It refuses an account that is already linked (409) and a branch where the account doesn't work (400). The branch scope check still applies (403).
- Once linked, the account appears wherever HR employees are listed: attendance, the shift planner, leave, payroll, staff reports and the employee file.

## Customization
The button follows the role permission `hr.employee.manage`, which the owner turns on or off per role in Roles. A separate Settings switch would need a new column, which means a migration. That is left for the owner to decide.
