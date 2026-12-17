-- HR-SCREENS-06: the full employee file, staff reports and the trainer workspace (owner's "ابنِ بهذا التصميم",
-- 2026-12-17). The screens read the existing HR tables; this migration only adds:
--   * staff_screen_settings: one row (id 1) of switches that show or hide each employee-file tab, each staff report
--     and the trainer workspace. Every switch starts on.
--   * permission_catalog: hr.screens.manage (ORG, changes those switches) and notify.contracts (ORG, the bell's alert
--     for contract versions waiting for approval). No defaults outside the owner.
--   * staff_notification_preferences may hold 'contracts'.
-- No existing row changes.
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('hr.screens.manage', 'notify.contracts');
--      DELETE FROM "staff_notification_preferences" WHERE "kind" = 'contracts'; then put back the kind check without it.
--   2. DELETE FROM "permission_catalog" WHERE "code" IN ('hr.screens.manage', 'notify.contracts');
--   3. DROP TABLE "staff_screen_settings";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed. Step 3 can run after it.

-- CreateTable
CREATE TABLE "staff_screen_settings" (
    "id" SMALLINT NOT NULL DEFAULT 1,
    "tab_employment" BOOLEAN NOT NULL DEFAULT true,
    "tab_contracts" BOOLEAN NOT NULL DEFAULT true,
    "tab_attendance" BOOLEAN NOT NULL DEFAULT true,
    "tab_shifts" BOOLEAN NOT NULL DEFAULT true,
    "tab_leaves" BOOLEAN NOT NULL DEFAULT true,
    "tab_payslips" BOOLEAN NOT NULL DEFAULT true,
    "tab_change_log" BOOLEAN NOT NULL DEFAULT true,
    "report_headcount" BOOLEAN NOT NULL DEFAULT true,
    "report_attendance" BOOLEAN NOT NULL DEFAULT true,
    "report_leaves" BOOLEAN NOT NULL DEFAULT true,
    "report_payroll_cost" BOOLEAN NOT NULL DEFAULT true,
    "trainer_workspace" BOOLEAN NOT NULL DEFAULT true,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "staff_screen_settings_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "staff_screen_settings" ADD CONSTRAINT "staff_screen_settings_single_row" CHECK ("id" = 1);

INSERT INTO "staff_screen_settings" ("id", "updated_at") VALUES (1, CURRENT_TIMESTAMP);

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('hr.screens.manage', 'ORG', false),
  ('notify.contracts', 'ORG', false);

-- The bell's new alert kind "contracts" (contract versions waiting for approval).
ALTER TABLE "staff_notification_preferences" DROP CONSTRAINT "staff_notification_preferences_kind_chk";
ALTER TABLE "staff_notification_preferences" ADD CONSTRAINT "staff_notification_preferences_kind_chk"
  CHECK ("kind" IN ('subscriptions', 'leads', 'cash', 'whatsapp', 'attendance', 'leaves', 'followups', 'stock', 'payroll', 'contracts'));
