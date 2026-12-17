# HR-STAFF-02 — Add-staff screen, classifications and teams

Status: implemented in this PR. Owner approval 2026-12-17 ("ابنِ المرحلة الثانية"), after the design followed the owner's two staff screenshots button by button. Owner rule: every button and its dependencies must be linked across the app.

## What changes

| Area | Behaviour |
|---|---|
| Add staff (`#/system/users/new`) | One save creates the account, role and branch, gender, classifications, default home page, photo and, with the HR switch on, the employee profile (title, start date, primary placement) and team. Nothing is saved if any part is refused. |
| Role picked | Suggests classifications (trainer for the trainer role, admin for managers and accountants, other for reception), shows the pages the role opens (`GET /staff/role-access`) and limits the home-page list to those pages. |
| Classifications | Trainer: appears in the trainer list at sale and passes the subscription trainer check. Sales: first in the seller list. Admin: filter on the staff list. Team lead: can lead a team. Other: job title in HR. No permission comes from a classification. |
| HR switch | Needs `hr.employee.manage` in the main branch; hidden for the kiosk. Uses the HR module's service inside the same transaction. |
| Staff list (`#/system/users`) | Counts (all, active, trainers, sales, inactive), filters (search, team, role, staff type, status, branch), one row per staff member with photo, roles and classifications, title and teams, status and date added, and the employee file (details, classifications, home page, photo, roles and branches, password, status). |
| Teams | Per branch, with leads. `hr.teams.read` / `hr.teams.manage`, BRANCH level, default OWNER and BRANCH_MANAGER. Members must work at the team's branch; only team-lead staff can lead. Archived teams leave every list. |
| Home page | `/auth/me` returns `defaultHomePage`; the app opens it once after sign-in when the person lands on the dashboard and may open that screen. |

## Data

Migration `20261217170000_hr_staff_02_wizard_teams`: `users.gender`, `users.staff_classifications`, `users.default_home_page`; tables `staff_photos`, `staff_teams`, `staff_team_members`; catalogue rows `hr.teams.read`, `hr.teams.manage`. No existing row changes. Rollback steps are in the migration header.

## Not in this PR

- Trainer workspace (a trainer's own members): subscriptions already store the trainer, so it can follow. No button for it is shown until it exists.
- Work schedule and shifts (phase 3), leave (phase 4), monthly payroll (phase 5, money: separate approval).
- Guided tour and explainer video.
