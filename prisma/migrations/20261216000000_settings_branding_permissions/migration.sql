-- Settings permissions (owner decision 2026-12-16): two new permission_catalog rows, no table change.
--   settings.view   opens the settings screen (branch-level; code default OWNER and BRANCH_MANAGER).
--   branding.manage changes the club name, logo, colours and colour style (organization-level; OWNER only).
-- No server route uses them; the frontend reads them. No personal data.
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('settings.view', 'branding.manage');
--   2. DELETE FROM "permission_catalog" WHERE "code" IN ('settings.view', 'branding.manage');
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('settings.view', 'BRANCH', false),
  ('branding.manage', 'ORG', false);
