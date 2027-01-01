# REVIEWS-01: monthly team reviews

Owner's approval (2026-12-26): «ابنِ تقييمات الفريق», answering a message that offered monthly reviews of the team with new
tables in code only. Pushing, merging and applying the migration to production each need their own yes.

## The page (`#/hr/reviews`, Staff > Team reviews)

- One month at a time, for the branch in view: everybody who worked there that month, the state of their review, its
  average and how it compares with the month before. A ring shows how many are shared. The list can be downloaded.
- States: not written, draft, shared and not read yet, read by the employee.
- **My reviews**: every employee sees their own shared reviews, from every branch. Nobody is told that a draft about them
  exists.

## Writing a review

- Each item is scored from 1 to 5 (poor, needs work, good, very good, excellent), with an example or a reason beside each
  score, what the employee does well, what to work on, and a note that only the management reads.
- The club starts with five items. The owner can rename, reorder, add and remove them, up to 15, for every branch. A
  review keeps the names it was written with.
- Beside the scores stand the month's figures the app already has: attendance and lateness, tasks finished and on time,
  the share of the sales target (never an amount), trainer sessions and warnings. They are never turned into a score.
- A draft can be half done. Sharing needs a score for every item, and whatever the settings make required.
- Sharing keeps the figures as they were that day. Until the employee confirms that they read it, the review can go back
  to a draft. After that it stays as it is. Only a draft can be deleted.
- Nobody writes their own review. A review can be written for this month and the 12 before it.
- An employee without an account cannot read it in the app, and the window says so before it is shared.

## Linked to the rest

- **My attendance**: the latest three reviews, once there is one.
- **Employee's file**: the last six months at the branch in view, for whoever reads the team's reviews.
- **Bell**: a review that waits to be read; in the first ten days of a month, how many of last month's are missing at a
  branch that uses reviews; and the employees' replies for seven days. It never says a score or a word of a review.
- **Staff**: the page can be a person's default home page.
- **Activity log**: each step, without the words of the review.
- **Staff app**: a later one needs only `mine`, `mine/:id` and `acknowledge`.

## Permissions and settings

| Permission | Default roles |
|---|---|
| `hr.reviews.own`: one's own shared reviews | Owner, branch manager, receptionist, accountant, trainer |
| `hr.reviews.read`: the branch's shared reviews | Owner, branch manager |
| `hr.reviews.write`: write and share them | Owner, branch manager |
| `hr.reviews.criteria`: the items, for the whole club | Owner |
| `notify.reviews`: the bell's cards | Owner, branch manager, receptionist, accountant, trainer |

Settings > Staff and access > Customise team reviews: what is asked for and what sharing requires, the employee's reply,
the download button, each of the month's figures, the last six months, and the cards in the employee's file and in "My
attendance". The server enforces the fields and leaves out the hidden figures.

## Data and API

- Migration `20261226090000_reviews_01_team_reviews`: tables `staff_review_criteria` (with five items), `staff_reviews`
  and `staff_review_scores`, five permission rows, and `reviews` in the check of `staff_notification_preferences.kind`.
  No existing row changes; the rollback is at the top of the file.
- `GET /hr/reviews`, `/one`, `/history`, `/mine`, `/mine/:id`, `/criteria`; `PUT /hr/reviews`, `/criteria`;
  `POST /hr/reviews/:id/reopen`, `/acknowledge`; `DELETE /hr/reviews/:id`.

## Not built

- Pay: a review changes no salary and gives no bonus. That is a money decision for the owner.
- Different weights for the items, or different items for each job.
- A review by the employee of themself, or by colleagues.
- Sending a review on WhatsApp.

Tests: `src/hr/reviews/reviews.rules.spec.ts`, `test/reviews.e2e-spec.ts`, `ReviewsPage.test.tsx`,
`NotificationBell.test.tsx`. Verification pending: none of them has run yet, and nobody has looked at the screens in a
browser.
