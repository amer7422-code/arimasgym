# NOTIF-CENTRE-001 — Staff notification centre (first slice)

**Date:** 2026-12-17
**Owner decision:** the owner chose a notification centre (a bell in the top bar) as the next update.

## What it does

A bell in the top bar shows how many alerts the staff member has not read. Opening it lists the alerts; each one
opens the screen where the work is done and is then marked read. "Mark all read" marks every current alert.

| Alert | Shown to staff holding | For each branch where they hold it | Opens |
|---|---|---|---|
| Subscriptions ending within the expiring window (Subscription settings, default 7 days) and not renewed | `subscription.expiring.manage` | count | Expiring subscriptions |
| Subscriptions that ended in the last 3 days and were not renewed | `subscription.expiring.manage` | count | Expiring subscriptions |
| Lead follow-ups due today or overdue (NEW, CONTACTED, TRIAL) | `lead.manage` | count | Leads |
| Cash drawers opened on an earlier day and still open | `cash.session` | count | Cash |

Staff who hold none of these permissions see no bell. "Not renewed" uses the same rule as the expiring list
(MEM-ADD-003): a later subscription of the same member replaces it.

## How it works

- Alerts are **computed from live data** when the bell loads (on sign-in, on window focus, every 5 minutes and on
  opening). No alert is stored, so an alert disappears as soon as its cause is dealt with.
- An alert carries a **count only**: no member or lead name, no phone number. The linked screen shows the people,
  under its own permission.
- Each alert's key is `kind:branchId:day` (the branch's local day). The only new table,
  `staff_notification_reads`, remembers which keys each staff member has read. Tomorrow's alert has a new key and is
  unread again. Reads older than 14 days are removed when the reader next marks something read.
- `POST /notifications/read` keeps only keys among the reader's current alerts, so a key cannot pre-mark or reveal an
  alert of a branch outside the reader's permissions. A malformed key is a 400.
- No new permission: each alert is gated by the permission of the screen it opens, per branch
  (`scopeForPermissions`).

## Relation to NOT-001

NOT-001 designs a persisted inbox fed by outbox events. That needs an event consumer running in production; the
general outbox worker is off (`OUTBOX_WORKER_ENABLED`), the registry allows one handler per event type (WhatsApp
already handles `member.created` and `membership.subscription.sold`), and a new handler would also pick up every
older pending event of its type. This slice does not touch the outbox. Event-fed items (for example a new lead or a
refund) can be added to the same bell once a consumer is approved; the bell's API and read state stay the same.

## Not in this slice

Push or WhatsApp delivery, per-user notification preferences, contract approvals (HR work is in progress separately),
and archived alerts.

## Rollback

Revert the PR, then `DROP TABLE "staff_notification_reads";`. No other table is touched.
