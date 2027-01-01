# CARE-01: complaints and suggestions

Owner's approval (2026-12-25): «ابنِ الشكاوى والمقترحات», answering a message that offered it with new tables, in code
only. Pushing, merging and applying the migration to production each need their own yes.

## The page (`#/feedback`, Club management > Complaints and suggestions)

- **Recording**: a complaint or a suggestion in the person's own words, from a member, a visitor or nobody named; what it
  is about, how urgent, the staff member it concerns, who handles it and the day to answer by.
- **List**: open, given to me, closed or all; search by number, text, name or phone; filters by kind, category,
  priority, handler, lateness and dates; download as CSV.
- **One case**: what was said, who handles it, the answer, the person's rating of the answer, and everything that
  happened to it with staff notes.
- **Figures**: the six cards the owner specified before (all, not read yet, complaints, suggestions, ratings, average).
- **Analytics** for chosen days: what the cases are about, average days to answer, who answers, and the visit ratings of
  guests from the invitations.

## Linked to the rest

- **Member's file**: their cases, and a button that records one for them.
- **Bell**: new cases and cases past their day for whoever sees the branch's list; one's own cases for whoever was given
  them. The red count on the page's icon follows.
- **Member app**: the routes are ready for it (write, read the answer, rate it). They answer 403 until the owner turns on
  "Sending them from the members' app" in the settings, and that app still needs its screen.
- **Staff app**: every step uses routes that a later staff app can call as they are.
- **Money**: nothing here moves money. A refund that a complaint ends in is made on its own screen, with its own
  permission.

## Rules

- Nobody sees, counts or handles a case about themselves, whatever they hold, the owner included. A case that a member
  writes in their app starts with nobody named, so whoever sees the list can read it until somebody names the person.
- Without `feedback.read` a person sees what they recorded or were given, and nothing else.
- Giving a new case to somebody starts it. Starting a case that nobody has takes it.
- Closing needs an answer, reopening needs a reason. Reopening clears the answer and the rating; the timeline keeps both.
- The person's words are never edited after saving, and no case is deleted.
- An answer is rated once, from 1 to 5.
- A member writes at most 5 in 24 hours in their app, and never sees staff notes, who handles it, or a case that staff
  recorded for them.
- The activity log names what changed, never the words of a case.

## Permissions and settings

| Permission | Default roles |
|---|---|
| `feedback.create`: record a case, follow one's own and work on what one was given | Owner, branch manager, receptionist, trainer |
| `feedback.read`: the branch's list and figures | Owner, branch manager |
| `feedback.manage`: classify, give, answer and reopen | Owner, branch manager |
| `notify.feedback`: the bell's cards | Owner, branch manager, receptionist, trainer |

Settings > Staff and permissions > Customise complaints and suggestions: the visitor's phone, the staff member concerned,
the handler and the day to answer by can each be hidden, optional or required; every button and part can be hidden.

## Data and API

- Migration `20261225170000_care_01_complaints_suggestions`: tables `member_feedback` and `member_feedback_events`, four
  permission rows, and `feedback` in the check of `staff_notification_preferences.kind`. No existing row changes; the
  rollback is at the top of the file.
- `/feedback` (list, record, figures, staff, one case, classify, assign, notes, status, rating),
  `GET /members/:id/feedback`, and `/member/feedback` for the member app.
- Audit `FEEDBACK_*`; events `care.feedback.created`, `.assigned`, `.status_changed` and `.rated`.

## Not built

- Telling the person about the answer by WhatsApp or in the member app.
- A public form behind a QR code, pictures with a complaint, and general surveys.
- Sharing new cases out by themselves, and a day to answer by that sets itself from the priority.

Tests: `src/feedback/feedback.rules.spec.ts`, `test/feedback.e2e-spec.ts`, `FeedbackPage.test.tsx`,
`NotificationBell.test.tsx`. Verification pending: no checks have been run yet.
