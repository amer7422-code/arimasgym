# NOTIF-HUB-01 — Notification centre linked to the whole app

Owner requests (2026-12-17): "حدث مركز الاشعارات و اربطة مع بقية النظام وجميع الوظائف المرطبطة بة مستقبلاً" and "واي ميزة
قابلة للتخصيص في الادوار في قسم الاشعارات و التبيهات أضفها تلقائيا". Standing rule: "يجب ان يترابط النظام مع بعضه".

## Recipient identity and read-state keys

The staff centre is staff-principal scoped. Its read-state and preference rows are keyed by the authenticated
staff account's **`User.id`** (`staff_notification_reads.user_id` and
`staff_notification_preferences.user_id`). This is not `EmployeeProfile.id`, a branch assignment ID, or a role ID;
there is no separate `Staff.id` owner in this contract. The API obtains the staff `User.id` from the authenticated
context and independently enforces each source's receive-kind and screen-permission scope.

Member in-app notifications use a different ownership key, **`Member.id`**, never the member's optional
`User.id`. Staff and member audiences remain isolated in storage, API authentication, and query scope.

## How it works

- One source per feature in `src/notifications/sources/` (cash, WhatsApp, leads and member follow-ups,
  subscriptions, staff attendance, stock). `sources/index.ts` lists them in the order the bell shows them.
- A source declares its receive kind (a switch in Roles > "الإشعارات والتنبيهات"), the screen permission of the page its
  cards open, whether it is organization-wide, the pattern of its card keys, and how to collect its cards from live
  data. The service asks every source, for the branches where the reader can open its screen and receives its kind.
- The read endpoint accepts only keys that match a source's pattern.
- The bell asks the server for every signed-in staff member and shows itself only when the server says the reader
  receives at least one kind. A kind the screen has no words for yet shows as a plain card instead of breaking.
- The staff edit page names each kind with the switch's label from the server, so a future kind needs no screen change.

## New alerts

| Card | Kind (switch) | Screen permission | Opens |
|---|---|---|---|
| Member follow-ups due today or overdue, per branch | `followups` (`notify.followups`) | `member.followup.manage` | Member follow-ups |
| Products out of stock or at the reorder level, per branch | `stock` (`notify.stock`) | `stock.read` | Products |
| WhatsApp messages that failed to send in the last day | `whatsapp` (`notify.whatsapp`) | `whatsapp.message.manage` (club-wide) | WhatsApp messages |

Defaults follow the screen permission, and the migration copies existing setting rows, so nobody's bell changes until
the owner turns a switch.

## Adding a feature's alerts later

1. Add the kind to `RECEIVE_KINDS` in `sources/types.ts`, its `notify.*` code in `common/permissions.ts` (level and the
   same role defaults as its screen permission), its Arabic label in the NOTIFICATIONS group of
   `common/permission-info.ts`, and a migration with its catalog row, copied setting rows and the preferences kind check.
2. Add a source file and list it in `sources/index.ts`.
3. Add its words, icon and buttons in `frontend/src/shared/NotificationBell.tsx`.

`notification-sources.spec.ts` fails the build if step 1 or 2 is missing, so a feature's alerts cannot reach the bell
without its switch in Roles. Staff leave (HR V2 phase 4) plugs in this way.

## Not built (no screen or no data yet)

Contracts waiting for approval (no contracts screen), stuck system events (no screen), and the other kinds in the
owner's example screens whose features are not built.
