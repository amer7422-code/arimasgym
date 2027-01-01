# NOTIF-CENTRE-001 — Staff notification centre (first slice)

**Date:** 2026-12-17
**Owner decisions:** the owner chose a notification centre (a bell in the top bar) as the next update, then sent
example screens: a header with the unread count and "mark all read", filter chips by category with counts, one
card per alert with an icon, title, text, time, an unread dot, a "read" button and buttons that open the work, and
"show all notifications" at the bottom.

## What it shows

| Card | Category chip | Shown to staff holding | Per | Buttons |
|---|---|---|---|---|
| A member's subscription ends within the expiring window and is not renewed | Subscriptions and renewals | `subscription.expiring.manage` | member | Open member, Renewals list |
| A member's subscription ended in the last 3 days and is not renewed | Subscriptions and renewals | `subscription.expiring.manage` | member | Open member, Renewals list |
| A cash drawer opened on an earlier day is still open (who opened it) | Team and cash | `cash.session` | drawer | Open cash |
| Lead follow-ups due today or overdue (how many, how old the oldest) | Messages and reminders | `lead.manage` | branch and day | Open leads |
| A WhatsApp number that was connected has dropped | Messages and reminders | `whatsapp.account.manage` (organization-wide) | number and change | Open WhatsApp numbers |

Staff holding none of these permissions see no bell. "Not renewed" uses the expiring list's rule (MEM-ADD-003): a
later subscription of the same member replaces it. Member cards are capped at 200 per kind; the renewals list has
the rest.

The owner's examples also showed trainer choice, invitations and salary advances (the advances were built later: ADV-01). The app has no data for those yet
(no general-coach choice on a sale, no invitation or advance requests), so they are not shown; each can be added
as a new card kind and chip when its feature exists. Buttons never approve or change anything from the bell; they
open the screen where that is done, under that screen's own permission.

## Recipient identity and ownership boundary

Staff notification read state is owned by the authenticated staff principal: **`User.id`**. The persisted key is
`staff_notification_reads.user_id = User.id` (composite primary key with `item_key`). Staff notification
preferences use the same `User.id` key in `staff_notification_preferences.user_id`.

There is no separate `Staff.id` identity in this notification contract. `EmployeeProfile.id` (HR employee record),
branch assignments, and role/custom-role IDs are not notification owners and must never be substituted for
`User.id`. Authentication resolves the signed-in staff principal to `User.id`; authorization and branch/permission
scope are evaluated independently before returning or marking any alert read.

This is deliberately distinct from member notifications: those are owned by `Member.id`, while `User.id` is only
the member's optional authentication link. The two audiences do not share recipient keys or read-state tables.

## How it works

- Cards are **computed from live data** when the bell loads (sign-in, window focus, every 5 minutes, and on
  opening). Nothing is stored about the alert itself, so a card disappears once its cause is dealt with.
- A card shows only what the screen it opens already shows the same reader: a member's name and plan, a staff
  member's name, a number's label. Never a phone number; lead cards are a count.
- Each card's key names what it is about (`subscriptions.expiring:<subscription>:<end date>`,
  `cash.session_left_open:<drawer>`, `leads.follow_up_due:<branch>:<day>`,
  `whatsapp.account_disconnected:<number>:<change time>`), so a read stays read while the situation is the same and a
  new situation is unread. The only new table, `staff_notification_reads`, holds the reader's read keys; reads older
  than 45 days are removed when the reader next marks something read.
- `POST /notifications/read` keeps only keys among the reader's current cards, so a key cannot pre-mark or reveal a
  card outside the reader's permissions. A malformed key is a 400.
- No new permission: each card is gated per branch (`scopeForPermissions`) by the permission of the screen it opens.

## Relation to NOT-001

NOT-001 designs a persisted inbox fed by outbox events. That needs an event consumer running in production; the
general outbox worker is off (`OUTBOX_WORKER_ENABLED`), the registry allows one handler per event type (WhatsApp
already handles `member.created` and `membership.subscription.sold`), and a new handler would also pick up every
older pending event of its type. This slice does not touch the outbox. Event-fed cards can be added to the same bell
once a consumer is approved; the API and read state stay the same.

## Not in this slice

Push or WhatsApp delivery, per-user preferences, and the card kinds listed above that have no data yet.

## Rollback

Revert the PR, then `DROP TABLE "staff_notification_reads";`. No other table is touched.
