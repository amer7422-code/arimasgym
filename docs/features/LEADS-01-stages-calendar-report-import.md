# LEADS-01: leads by stage, on a calendar, in a report and from a file

Batch «العملاء المحتملون» of the readiness map, the part that needs no database change. The screen had one list with a
free-text source, and a follow-up note could not set the next date.

## What it adds to the leads screen (`#/leads`)

- **List:** search by name or phone.
- **Stages:** a column for each stage with its count and first 30 leads. A card moves with its own stage list. A lost lead
  may come back; a converted one opens the member's file.
- **Calendar:** the open follow-ups of a month by day in the branch, how many are late, and how many have no date. A day
  opens its people with the same buttons as the list.
- **Report:** for the leads recorded in a period: how many there were, how many were followed up at least once, how many
  became members, their present stages, and the same by source.
- **Import:** a CSV file with `full_name`, `phone`, `source`, `next_follow_up` (YYYY-MM-DD) and `notes`. It is checked
  first and nothing is saved unless every row is right.
- **Source:** the field offers the registration sources of the subscription settings, then other names already on leads.
  Any text is still accepted.
- **Follow-up note:** may set the next date. Left empty, the lead has no next date, as before.

## Rules

- One branch at a time, as the list.
- A source is counted once whatever its spaces and letter case.
- The report counts present stages, because the stages a lead passed through are not kept.
- An imported phone is refused when it belongs to a member, to an open lead of the branch, or twice in the file. A lost
  lead's phone may be imported again. At most 2000 rows and 2 MB.
- A follow-up date from a file falls at nine in the morning in the branch.
- What Settings makes required on the leads screen is required in a file too.

## Permission and settings

- `lead.manage` for everything; the import also needs `import.run`.
- Settings → العملاء والتسجيل → تخصيص شاشة العملاء المحتملين shows or hides the stages, the calendar, the report and the
  import button. No new permission and no database change.

## API

`GET /leads/board`, `/leads/calendar?month=`, `/leads/funnel?from=&to=`, `/leads/sources` (each with `branchId`),
`POST /leads/import` and `search` on `GET /leads`. The import writes one audit row (`LEADS_IMPORTED`) and one
`crm.lead.created` event for each lead.

## Not built

- A staff member responsible for each lead, comparing the team and keeping to follow-ups: they need a new column on
  `leads`, so a migration and the owner's approval.
- Ready-made call notes and follow-up sequences.

Tests: `src/members/lead-views.spec.ts`, `test/lead-views.e2e-spec.ts`, `LeadsPage.test.tsx`. Verification pending: no
checks have been run yet.
