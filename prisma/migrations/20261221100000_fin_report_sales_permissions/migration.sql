-- FIN-REPORT-01: configurable subscription-sales visibility.
-- Both permissions are branch-scoped and remain opt-in for non-owner roles.
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('report.sales.own', 'BRANCH', false),
  ('report.sales.all', 'BRANCH', false);
