-- HR-LEAVES-04 (owner approval 2026-12-17, "ابنِ بهذا التصميم", answering "build leave with this design and these
-- three choices?"): staff leave.
--   * leave_types: kinds of leave for the whole organization, each paid or unpaid (a mark only; the payroll phase
--     decides any effect on pay) with a default number of days per calendar year, or none for no yearly limit.
--     Three rows are added: annual (paid, 21 days), sick (paid, no limit) and unpaid (no limit). The owner can
--     rename, change or add types.
--   * leave_allowances: one employee's own number of days of one type in one year, in place of the default.
--   * leave_requests: whole-day requests (personal data: when a person is away and why), decided by someone other
--     than the employee; never deleted.
--   * permission_catalog: hr.leaves.read, hr.leaves.approve (BRANCH), hr.leaves.manage (ORG), notify.leaves
--     (BRANCH). staff_notification_preferences may hold 'leaves'.
-- No existing row changes.
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('hr.leaves.read', 'hr.leaves.approve',
--      'hr.leaves.manage', 'notify.leaves');
--      DELETE FROM "staff_notification_preferences" WHERE "kind" = 'leaves'; then put back the kind check without it.
--   2. DELETE FROM "permission_catalog" WHERE "code" IN (the same four codes);
--   3. DROP TABLE "leave_requests", "leave_allowances", "leave_types";   (loses leave history)
--   4. DROP TYPE "LeaveRequestStatus";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed. Steps 3 and 4 can run after it.

CREATE TYPE "LeaveRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

CREATE TABLE "leave_types" (
    "id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "color" VARCHAR(7) NOT NULL,
    "paid" BOOLEAN NOT NULL DEFAULT true,
    "yearly_days" SMALLINT,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "leave_types_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "leave_types_yearly_days" CHECK ("yearly_days" IS NULL OR "yearly_days" BETWEEN 0 AND 366),
    CONSTRAINT "leave_types_color" CHECK ("color" ~ '^#[0-9a-fA-F]{6}$')
);

CREATE TABLE "leave_allowances" (
    "employee_profile_id" UUID NOT NULL,
    "leave_type_id" UUID NOT NULL,
    "year" SMALLINT NOT NULL,
    "days" SMALLINT NOT NULL,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "leave_allowances_pkey" PRIMARY KEY ("employee_profile_id", "leave_type_id", "year"),
    CONSTRAINT "leave_allowances_ranges" CHECK ("year" BETWEEN 2000 AND 2100 AND "days" BETWEEN 0 AND 366)
);

CREATE TABLE "leave_requests" (
    "id" UUID NOT NULL,
    "employee_profile_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "leave_type_id" UUID NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "days" SMALLINT NOT NULL,
    "paid" BOOLEAN NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "status" "LeaveRequestStatus" NOT NULL DEFAULT 'PENDING',
    "requested_by_id" UUID NOT NULL,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "decision_note" VARCHAR(300),
    "cancelled_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leave_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "leave_requests_dates" CHECK ("ends_on" >= "starts_on" AND "days" = ("ends_on" - "starts_on") + 1),
    CONSTRAINT "leave_requests_decision" CHECK (
      ("status" = 'PENDING' AND "decided_by_id" IS NULL AND "cancelled_by_id" IS NULL)
      OR ("status" IN ('APPROVED', 'REJECTED') AND "decided_by_id" IS NOT NULL AND "decided_at" IS NOT NULL AND "cancelled_by_id" IS NULL)
      OR ("status" = 'CANCELLED' AND "cancelled_by_id" IS NOT NULL AND "cancelled_at" IS NOT NULL)
    )
);

CREATE UNIQUE INDEX "leave_types_name_key" ON "leave_types"("name");

CREATE INDEX "leave_allowances_leave_type_id_idx" ON "leave_allowances"("leave_type_id");

CREATE INDEX "leave_requests_employee_profile_id_starts_on_idx" ON "leave_requests"("employee_profile_id", "starts_on");

CREATE INDEX "leave_requests_branch_id_status_idx" ON "leave_requests"("branch_id", "status");

CREATE INDEX "leave_requests_leave_type_id_idx" ON "leave_requests"("leave_type_id");

ALTER TABLE "leave_allowances" ADD CONSTRAINT "leave_allowances_employee_profile_id_fkey" FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "leave_allowances" ADD CONSTRAINT "leave_allowances_leave_type_id_fkey" FOREIGN KEY ("leave_type_id") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_employee_profile_id_fkey" FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_leave_type_id_fkey" FOREIGN KEY ("leave_type_id") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The owner's three choices: annual 21 days a year (paid), sick with no limit (paid), unpaid with no limit.
INSERT INTO "leave_types" ("id", "name", "color", "paid", "yearly_days", "updated_at") VALUES
  (gen_random_uuid(), 'سنوية', '#10b981', true, 21, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'مرضية', '#f59e0b', true, NULL, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'بدون أجر', '#64748b', false, NULL, CURRENT_TIMESTAMP);

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('hr.leaves.read', 'BRANCH', false),
  ('hr.leaves.approve', 'BRANCH', false),
  ('hr.leaves.manage', 'ORG', false),
  ('notify.leaves', 'BRANCH', false);

-- The bell's new alert kind "leaves" (requests waiting for a decision), with the employee exceptions of
-- NOTIF-RBAC-01. No setting rows exist for hr.leaves.approve yet, so there is nothing to copy.
ALTER TABLE "staff_notification_preferences" DROP CONSTRAINT "staff_notification_preferences_kind_chk";
ALTER TABLE "staff_notification_preferences" ADD CONSTRAINT "staff_notification_preferences_kind_chk"
  CHECK ("kind" IN ('subscriptions', 'leads', 'cash', 'whatsapp', 'attendance', 'leaves'));
