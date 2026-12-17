-- NOTIF-RBAC-01 (owner request 2026-12-17): a Roles group "الإشعارات والتنبيهات" that picks which alerts reach each
-- role's bell, and per-employee exceptions set from the staff edit page.
--   * permission_catalog: notify.subscriptions, notify.leads, notify.cash (BRANCH) and notify.whatsapp (ORG); never
--     the kiosk.
--   * role_permission_settings: every existing row of the screen permission each alert opens is copied to its receive
--     code with the same granted value (subscription.expiring.manage -> notify.subscriptions, lead.manage ->
--     notify.leads, cash.session -> notify.cash, whatsapp.account.manage -> notify.whatsapp), so every role keeps
--     exactly the alerts it gets today. The copies keep the original row's updated_by_id; no role_permission_changes
--     row is written because nobody changed a switch.
--   * staff_notification_preferences: one row per employee and alert kind the owner or a manager set by hand. No row
--     means the employee follows their role. A row never lets an alert through without the screen permission.
--
-- Rollback:
--   1. DROP TABLE "staff_notification_preferences";
--   2. DELETE FROM "role_permission_settings" WHERE "permission" IN ('notify.subscriptions', 'notify.leads',
--      'notify.cash', 'notify.whatsapp');
--   3. DELETE FROM "permission_catalog" WHERE "code" IN (the same four codes);
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 3 comes
-- before the code rollback is deployed. Switches and exceptions set after release are lost.

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('notify.subscriptions', 'BRANCH', false),
  ('notify.leads', 'BRANCH', false),
  ('notify.cash', 'BRANCH', false),
  ('notify.whatsapp', 'ORG', false);

INSERT INTO "role_permission_settings" ("id", "role", "custom_role_id", "branch_id", "permission", "granted", "updated_by_id", "updated_at")
SELECT gen_random_uuid(), s."role", s."custom_role_id", s."branch_id", code."receive", s."granted", s."updated_by_id", now()
FROM "role_permission_settings" s
JOIN (VALUES
  ('subscription.expiring.manage', 'notify.subscriptions'),
  ('lead.manage', 'notify.leads'),
  ('cash.session', 'notify.cash'),
  ('whatsapp.account.manage', 'notify.whatsapp')
) AS code("screen", "receive") ON code."screen" = s."permission";

CREATE TABLE "staff_notification_preferences" (
  "user_id"       UUID NOT NULL,
  "kind"          VARCHAR(40) NOT NULL,
  "enabled"       BOOLEAN NOT NULL,
  "updated_by_id" UUID,
  "updated_at"    TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "staff_notification_preferences_pkey" PRIMARY KEY ("user_id", "kind"),
  CONSTRAINT "staff_notification_preferences_kind_chk" CHECK ("kind" IN ('subscriptions', 'leads', 'cash', 'whatsapp')),
  CONSTRAINT "staff_notification_preferences_user_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "staff_notification_preferences_updated_by_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
