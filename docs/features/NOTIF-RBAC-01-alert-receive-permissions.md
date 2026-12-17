# NOTIF-RBAC-01 — Alert receive permissions and per-employee exceptions

Owner request (2026-12-17), with example screens: add "الإشعارات والتنبيهات" to Roles. "صلاحيات الاستقبال تتحكم في
أنواع الإشعارات في لوحة التحكم وتطبيق الموظفين ولا تمنح صلاحية استخدام الميزة أو الموافقة على الطلبات. يمكنك إدارة
استثناءات كل مستخدم من صفحة تعديل حساب الموظف."

## What was built

- Roles group `NOTIFICATIONS` with one receive switch per alert kind the bell has today:
  `notify.subscriptions`, `notify.leads`, `notify.cash` (BRANCH) and `notify.whatsapp` (ORG).
- An alert shows in a branch only with both its receive permission and the permission of the screen it opens
  (`subscription.expiring.manage`, `lead.manage`, `cash.session`, `whatsapp.account.manage`). The receive switch
  never grants using a feature or approving anything.
- Defaults follow the screen permission, and the migration copies every existing setting row of each screen
  permission to its receive code, so no bell changes on release.
- Per-employee exceptions on the staff edit page (Users > Edit): for each kind, "حسب الدور", "تشغيل لهذا الموظف" or
  "إيقاف لهذا الموظف". Stored in `staff_notification_preferences`; no row means the role decides. An exception
  replaces the receive switch in every branch of the employee and never replaces the screen permission.
- `GET`/`PUT /staff/:userId/notification-preferences`, guarded like editing the employee's profile (`staff.update` +
  `staff.manage` in every branch of the employee, never one's own account). Changes are written to the audit log as
  `STAFF_NOTIFICATIONS_UPDATED`.
- `GET /notifications` returns `receiving`, the kinds the reader receives somewhere; the bell hides when it is empty.

## Not built (no data in the app yet)

The owner's screens list about 23 kinds. Only four have data today. The rest (staff attendance, HR requests,
approvals, tasks, goals, trainer assignment, posts, guard alerts, backups, daily summary, trainer sessions, bookings,
member feedback, payments and accounting events, password safety reminders) get a switch when their feature exists,
following the same pattern: one `notify.*` code in this group, its screen permission, and a kind in
`src/notifications/notification-kinds.ts`. There is no separate staff app yet, so "لوحة التحكم وتطبيق الموظفين" is the
same bell.
