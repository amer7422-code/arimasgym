# HR-PEOPLE-09: hiring, staff documents, warnings, training and announcements

Owner's approval (2026-12-25): «ابنِ الموارد البشرية», answering a question that offered it as hiring, documents, warnings,
training and announcements and said that it adds tables to the database. The migration was approved for the build only.
Pushing, merging and applying it to production each need their own yes.

## 1. What it adds

**HR > Staff affairs** (`#/hr/people`), for the branch in view:

- **Hiring**: vacancies with how many people are wanted, and everybody who applied, with their CV, a rating and every step
  they went through: new, interview, offer, hired, not accepted or withdrew.
- **Documents**: the papers of each employee with their last day, what is missing and what ends within 30 days. A PDF or a
  picture up to 3 MB can be kept with each.
- **Warnings**: verbal, written or final, with what happened, what is asked of the employee and until when it counts.
- **Training**: the club's courses, who has to take them and by when, and when a certificate ends.
- **Announcements**: news for one branch or every branch, for everybody or some classifications, and who read it.

**Each person** sees their own on **My attendance**: announcements to read, warnings to confirm and answer once, training
to report as finished and the last days of their papers. A line at the top of the app stays until they do.

## 2. The rules

- **Hiring** ends in one of three ways: the add-staff page filled with the applicant's details (a login and an employee
  file), an employee file without a login, or only the mark. One phone number applies once for a vacancy.
- **A document** is removed with a reason: the file is deleted for good, and the line stays. Of two papers of one kind the
  one that lasts longest counts. Opening a file is written to the activity log.
- **A warning** is never deleted or rewritten; a mistake is withdrawn with a reason. Nobody issues or withdraws their own.
  It takes nothing from the pay; a deduction stays a payroll line.
- **Training**: the employee says they finished, and somebody else confirms with the day and a score. A course that lasts
  some months writes the last day of the certificate, and can then be given again.
- **An announcement** is not edited once it is out: it is archived and written again. The one who wrote it is not counted
  among its readers.

## 3. Links to the rest of the system

| Part | What happens |
|---|---|
| Add staff | Opened from an applicant it starts with their details; saving marks them as hired |
| Employee file | Three new tabs: documents, warnings and training |
| My attendance | Each person's own records |
| Bell | New applicants, papers ending, late training and training to confirm, for holders of `notify.people` and the read permission |
| Activity log | Every step, in words |
| Payroll | Not touched |
| Staff app, later | The routes hold no screen of their own; `/hr/my-records` already answers with everything a person needs |

## 4. Settings and permissions

- Settings > Staff and permissions > Customise staff affairs: hide or show each part and button, and say whether an
  applicant's e-mail, source and CV, a document's file, and a warning's request and last day are asked for or required.
  The server refuses what lacks a required one.
- Settings > Staff screens: the three tabs of the employee file.

| Permission | Default |
|---|---|
| `hr.hiring.*`, `hr.warnings.*`, `hr.training.*`, `hr.announcements.manage`, `notify.people` | owner, branch manager |
| `hr.documents.read`, `hr.documents.manage` | owner only, because the papers hold identity and health data |

All can be changed in Roles.

## 5. Database (migration `20261225090000_hr_people_09_staff_affairs`)

New tables: `hr_files`, `job_openings`, `job_applicants`, `job_applicant_events`, `employee_document_types` (seven ready
kinds, none required), `employee_documents`, `employee_warnings`, `training_courses`, `training_assignments`,
`staff_announcements`, `staff_announcement_reads`. Three switches on `staff_screen_settings`, all on, and ten permissions.

Additive; no existing row changes. The rollback is written at the top of the migration. Production needs a fresh Neon
backup branch first, and the backup slots are full. Files are kept in the database, so they count towards its storage.

## 6. Not built

- A public page where people apply by themselves, and messages to applicants.
- Deleting old applicants after some months. How long the club keeps their data is the owner's decision.
- Appraisals, assets handed to staff, and end-of-service steps.
- Sending a warning or an announcement by WhatsApp; both show in the app only.
- Messages between people, and announcements to members.

## 7. Tests

`src/hr/people/people.rules.spec.ts`, `test/people.e2e-spec.ts` and `PeoplePage.test.tsx`. No checks were run locally;
verification pending.
