-- MEM-ADD-004: enforce member registration and contact-data policy on every write path.
-- The two contact permissions preserve reception and branch-manager access while allowing custom roles
-- to separate viewing from editing guardian/emergency details.
-- Rollback: delete role_permission_settings rows and permission_catalog rows for the two codes,
-- then revert the application commit. No member data is changed by this migration.

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('member.contact.read', 'BRANCH', false),
  ('member.contact.manage', 'BRANCH', false);
