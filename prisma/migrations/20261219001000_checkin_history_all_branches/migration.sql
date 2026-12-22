-- Unified Attendance Center: cross-branch history is a separate organization-level capability.
-- Existing deployments already applied the original checkin.history.read migration.
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed")
VALUES ('checkin.history.all_branches', 'ORG', false);
