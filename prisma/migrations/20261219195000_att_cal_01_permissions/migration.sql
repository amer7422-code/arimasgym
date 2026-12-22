-- ATT-CAL-01: separate branch analytics, organization comparison, and export permissions.
-- No non-owner role receives these permissions by default.
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('attendance.analytics.read', 'BRANCH', false),
  ('attendance.analytics.all_branches', 'ORG', false),
  ('attendance.report.export', 'BRANCH', false);
