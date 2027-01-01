# LEADS-02: a staff member for each lead

Owner's approval (2026-12-25): «موظف لكل عميل محتمل», answering a question that offered it with a new field in the
database, in code only. Pushing, merging and applying the migration to production each need their own yes.

## What it adds to the leads screen (`#/leads`)

- **Who looks after a lead**: a column in the list, and a line on the cards of the stages and the calendar.
- **Filter**: my leads, the leads nobody has, or one staff member's, in the list, the stages and the calendar.
- **Taking a lead**: "I will follow it" on a lead nobody has, and "Give it back" on one's own.
- **Giving leads**: tick leads in the list and give them to one staff member, or take them back.
- **New enquiry and file import**: a field for the staff member. It starts at oneself for a person who can choose nobody
  else.
- **Report**: staff compared, for the leads of the period: how many, followed up, became members and the share; the
  follow-ups each person recorded; and what is open and late today. A name opens that person's leads.
- **Alert**: the bell's card for late follow-ups says how many of them are the reader's own.

## Rules

- A lead can be given to active staff who hold `lead.manage` at its branch, custom roles included; never the kiosk.
- `lead.assign` gives leads to anyone there. Without it a person can only take a lead that nobody has, or give back
  their own, so nobody takes a colleague's lead.
- Only open leads change hands. A converted or lost lead keeps its name, so the report stays right.
- Everybody with `lead.manage` still sees every lead of the branch; the filter only narrows.
- Whoever leaves or loses the permission stays in the filter while they have open leads, so that these can be given on.
- Existing leads have nobody. A walk-in booking's lead and an invitation start with nobody too.
- The report counts a lead for who has it now; earlier holders are in the activity log.

## Permission and settings

- New permission `lead.assign` (branch level): owner and branch manager by default.
- Settings > Customers and registration > Customise the leads screen: the field (hidden, optional or required), the
  buttons, the column with its filter, and the comparison in the report. A required field is required in a file too.

## Data and API

- Migration `20261225150000_leads_02_assigned_staff`: `leads.assigned_to_id` (empty for every lead), an index, and the
  permission's row. No existing row changes; the rollback is at the top of the file.
- `GET /leads/staff?branchId=`, `POST /leads/assign` (up to 200 leads), `assignedTo` on `GET /leads`, `/leads/board` and
  `/leads/calendar`, `assignedToId` on `POST /leads` and `/leads/import`, `staff` in `/leads/funnel`.
- Audit `LEAD_ASSIGNED`; event `crm.lead.assigned` for each lead.

## Not built

- Sharing new leads out by themselves, targets for each person, and a message to the staff member when a lead arrives.
- Making the follow-up person the seller of the first sale: the sale keeps its own rule.
- Ready-made call notes and follow-up sequences.

Tests: `src/members/lead-assign.spec.ts`, `test/lead-assign.e2e-spec.ts`, `LeadsPage.test.tsx`, `NotificationBell.test.tsx`.
Verification pending: no checks have been run yet.
