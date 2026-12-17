-- HR-RBAC-01 (owner approval 2026-12-17): staff.manage split by action. No table or column changes.
--   * permission_catalog: staff.read, staff.create, staff.update, staff.password.reset, staff.status (BRANCH level,
--     never the kiosk).
--   * role_permission_settings: every existing staff.manage row (system role or custom role, organization or one
--     branch) is copied to the five new codes with the same granted value, so each role keeps exactly the access it
--     has today. The copied rows keep the original row's updated_by_id; no role_permission_changes row is written
--     because nobody changed a switch. The code defaults give the five codes to the same system roles as
--     staff.manage (OWNER and BRANCH_MANAGER).
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('staff.read', 'staff.create', 'staff.update',
--      'staff.password.reset', 'staff.status');
--   2. DELETE FROM "permission_catalog" WHERE "code" IN (the same five codes);
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed. Switches the owner changed on the new codes after release are lost by step 1.

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('staff.read', 'BRANCH', false),
  ('staff.create', 'BRANCH', false),
  ('staff.update', 'BRANCH', false),
  ('staff.password.reset', 'BRANCH', false),
  ('staff.status', 'BRANCH', false);

INSERT INTO "role_permission_settings" ("id", "role", "custom_role_id", "branch_id", "permission", "granted", "updated_by_id", "updated_at")
SELECT gen_random_uuid(), s."role", s."custom_role_id", s."branch_id", code."permission", s."granted", s."updated_by_id", now()
FROM "role_permission_settings" s
CROSS JOIN (VALUES ('staff.read'), ('staff.create'), ('staff.update'), ('staff.password.reset'), ('staff.status')) AS code("permission")
WHERE s."permission" = 'staff.manage';
