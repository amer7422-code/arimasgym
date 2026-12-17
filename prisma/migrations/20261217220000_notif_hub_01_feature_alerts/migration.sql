-- NOTIF-HUB-01 (owner request 2026-12-17): link the notification centre to the rest of the app. Two new kinds of
-- alert get their switch in Roles > "الإشعارات والتنبيهات"; failed WhatsApp messages join the existing WhatsApp kind.
--   * permission_catalog: notify.followups (member follow-ups due) and notify.stock (low or out of stock), BRANCH
--     level, never the kiosk.
--   * role_permission_settings: every existing row of member.followup.manage is copied to notify.followups, and of
--     stock.read to notify.stock, with the same granted value, so each role receives the new alerts exactly where it
--     can already open their screen. The copies keep the original row's updated_by_id; no role_permission_changes
--     row is written because nobody changed a switch.
--   * staff_notification_preferences may hold the two new kinds.
--
-- Rollback:
--   1. DELETE FROM "staff_notification_preferences" WHERE "kind" IN ('followups', 'stock'); then put back the kind
--      check without them.
--   2. DELETE FROM "role_permission_settings" WHERE "permission" IN ('notify.followups', 'notify.stock');
--   3. DELETE FROM "permission_catalog" WHERE "code" IN ('notify.followups', 'notify.stock');
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 3 comes
-- before the code rollback is deployed.

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('notify.followups', 'BRANCH', false),
  ('notify.stock', 'BRANCH', false);

INSERT INTO "role_permission_settings" ("id", "role", "custom_role_id", "branch_id", "permission", "granted", "updated_by_id", "updated_at")
SELECT gen_random_uuid(), s."role", s."custom_role_id", s."branch_id", code."receive", s."granted", s."updated_by_id", now()
FROM "role_permission_settings" s
JOIN (VALUES
  ('member.followup.manage', 'notify.followups'),
  ('stock.read', 'notify.stock')
) AS code("screen", "receive") ON code."screen" = s."permission"
WHERE s."role" IS DISTINCT FROM 'KIOSK';

ALTER TABLE "staff_notification_preferences" DROP CONSTRAINT "staff_notification_preferences_kind_chk";
ALTER TABLE "staff_notification_preferences" ADD CONSTRAINT "staff_notification_preferences_kind_chk"
  CHECK ("kind" IN ('subscriptions', 'leads', 'cash', 'whatsapp', 'attendance', 'leaves', 'followups', 'stock'));
