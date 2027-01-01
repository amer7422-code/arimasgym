-- PAY-EXTRAS-01: fixed monthly allowances, and overtime a manager approves (owner chose the rule on 2027-01-01,
-- "ابنِ الإضافي بموافقة", after being shown that it adds tables in code only and that nothing is pushed or merged before
-- they approve).
--   * pay_extra_settings: what a branch allows. No row means both are switched off, so nothing changes until the owner
--     turns one on.
--   * employee_allowances: a monthly amount with a name, from a month on and until another if wanted. Payroll puts each
--     approved one on the payslip as its own automatic line.
--   * overtime_approvals: one row for each decision about the minutes worked after a shift. The minutes come from the
--     attendance; a day nobody decided has no row. payroll_slip_id is the payslip that pays them.
--   * payroll_slip_lines.allowance_id (nullable): the allowance an automatic line was made from.
--   * PayrollLineKind gains OVERTIME: an automatic line with the month's approved overtime.
--   * permission_catalog: overtime.own, overtime.approve, allowance.record, allowance.approve, notify.overtime (BRANCH)
--     and pay.extras.manage (ORG). The kind "overtime" joins the bell's preferences.
-- No existing row changes.
--
-- Rollback (only while no approved payroll month holds overtime or an automatic allowance):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('overtime.own', 'overtime.approve',
--      'allowance.record', 'allowance.approve', 'pay.extras.manage', 'notify.overtime'); then the same codes FROM
--      "permission_catalog" ("code"). DELETE FROM "staff_notification_preferences" WHERE "kind" = 'overtime'; then put
--      back the CHECK "staff_notification_preferences_kind_chk" without 'overtime'.
--   2. DELETE FROM "payroll_slip_lines" WHERE "kind"::text = 'OVERTIME' OR "allowance_id" IS NOT NULL; then calculate the
--      open months again. ALTER TABLE "payroll_slip_lines" DROP COLUMN "allowance_id".
--   3. DROP TABLE "overtime_approvals", "employee_allowances", "pay_extra_settings"; DROP FUNCTION
--      "overtime_approvals_frozen"(). The enum value can stay: nothing uses it.
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 1 comes before
-- the code rollback is deployed.

-- AlterEnum
ALTER TYPE "PayrollLineKind" ADD VALUE 'OVERTIME';

-- CreateTable
CREATE TABLE "pay_extra_settings" (
    "branch_id" UUID NOT NULL,
    "overtime_enabled" BOOLEAN NOT NULL DEFAULT false,
    "day_percent" DECIMAL(5,2) NOT NULL DEFAULT 35,
    "night_percent" DECIMAL(5,2) NOT NULL DEFAULT 70,
    "night_from_minute" SMALLINT NOT NULL DEFAULT 1140,
    "night_until_minute" SMALLINT NOT NULL DEFAULT 420,
    "min_minutes" SMALLINT NOT NULL DEFAULT 30,
    "hours_per_day" DECIMAL(4,2) NOT NULL DEFAULT 8,
    "with_allowances" BOOLEAN NOT NULL DEFAULT true,
    "allowances_enabled" BOOLEAN NOT NULL DEFAULT false,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pay_extra_settings_pkey" PRIMARY KEY ("branch_id"),
    CONSTRAINT "pay_extra_settings_percent_chk" CHECK ("day_percent" BETWEEN 0 AND 300 AND "night_percent" BETWEEN 0 AND 300),
    CONSTRAINT "pay_extra_settings_night_chk" CHECK ("night_from_minute" BETWEEN 0 AND 1439 AND "night_until_minute" BETWEEN 0 AND 1439),
    CONSTRAINT "pay_extra_settings_minutes_chk" CHECK ("min_minutes" BETWEEN 1 AND 240),
    CONSTRAINT "pay_extra_settings_hours_chk" CHECK ("hours_per_day" BETWEEN 1 AND 24)
);

-- CreateTable
CREATE TABLE "employee_allowances" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "employee_profile_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "starts_month" DATE NOT NULL,
    "ends_month" DATE,
    "status" VARCHAR(10) NOT NULL DEFAULT 'PENDING',
    "requested_by_id" UUID NOT NULL,
    "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "decision_note" VARCHAR(500),
    "stopped_by_id" UUID,
    "stopped_at" TIMESTAMPTZ(6),

    CONSTRAINT "employee_allowances_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "employee_allowances_amount_chk" CHECK ("amount" > 0),
    CONSTRAINT "employee_allowances_months_chk" CHECK (
      EXTRACT(DAY FROM "starts_month") = 1
      AND ("ends_month" IS NULL OR (EXTRACT(DAY FROM "ends_month") = 1 AND "ends_month" >= "starts_month"))
    ),
    CONSTRAINT "employee_allowances_status_chk" CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
    -- Nobody approves what they wrote.
    CONSTRAINT "employee_allowances_decided_chk" CHECK (
      "status" <> 'APPROVED' OR ("decided_by_id" IS NOT NULL AND "decided_at" IS NOT NULL AND "decided_by_id" <> "requested_by_id")
    )
);

-- CreateTable
CREATE TABLE "overtime_approvals" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "employee_profile_id" UUID NOT NULL,
    "shift_id" UUID,
    "shift_name" VARCHAR(80) NOT NULL,
    "work_date" DATE NOT NULL,
    "from_at" TIMESTAMPTZ(6) NOT NULL,
    "to_at" TIMESTAMPTZ(6) NOT NULL,
    "counted_minutes" INTEGER NOT NULL,
    "status" VARCHAR(10) NOT NULL,
    "day_minutes" INTEGER NOT NULL DEFAULT 0,
    "night_minutes" INTEGER NOT NULL DEFAULT 0,
    "day_percent" DECIMAL(5,2) NOT NULL,
    "night_percent" DECIMAL(5,2) NOT NULL,
    "hours_per_day" DECIMAL(4,2) NOT NULL,
    "with_allowances" BOOLEAN NOT NULL,
    "note" VARCHAR(500),
    "decided_by_id" UUID NOT NULL,
    "decided_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "payroll_slip_id" UUID,
    "amount" DECIMAL(14,2),

    CONSTRAINT "overtime_approvals_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "overtime_approvals_status_chk" CHECK ("status" IN ('APPROVED', 'REJECTED')),
    CONSTRAINT "overtime_approvals_span_chk" CHECK ("to_at" > "from_at" AND "counted_minutes" > 0),
    CONSTRAINT "overtime_approvals_minutes_chk" CHECK (
      "day_minutes" >= 0 AND "night_minutes" >= 0 AND "day_minutes" + "night_minutes" <= "counted_minutes"
      AND ("status" = 'APPROVED') = ("day_minutes" + "night_minutes" > 0)
    ),
    -- Only approved minutes are paid, and a payslip knows how much it pays for them.
    CONSTRAINT "overtime_approvals_slip_chk" CHECK ("payroll_slip_id" IS NULL OR ("status" = 'APPROVED' AND "amount" IS NOT NULL))
);

-- AlterTable
ALTER TABLE "payroll_slip_lines" ADD COLUMN "allowance_id" UUID;

-- CreateIndex
CREATE INDEX "employee_allowances_branch_id_status_idx" ON "employee_allowances"("branch_id", "status");
CREATE INDEX "employee_allowances_employee_profile_id_starts_month_idx" ON "employee_allowances"("employee_profile_id", "starts_month");
-- The end of a shift is decided once.
CREATE UNIQUE INDEX "overtime_approvals_employee_profile_id_from_at_key" ON "overtime_approvals"("employee_profile_id", "from_at");
CREATE INDEX "overtime_approvals_branch_id_work_date_idx" ON "overtime_approvals"("branch_id", "work_date");
CREATE INDEX "overtime_approvals_shift_id_idx" ON "overtime_approvals"("shift_id");
CREATE INDEX "overtime_approvals_payroll_slip_id_idx" ON "overtime_approvals"("payroll_slip_id");
CREATE INDEX "payroll_slip_lines_allowance_id_idx" ON "payroll_slip_lines"("allowance_id");

-- AddForeignKey
ALTER TABLE "pay_extra_settings" ADD CONSTRAINT "pay_extra_settings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employee_allowances" ADD CONSTRAINT "employee_allowances_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employee_allowances" ADD CONSTRAINT "employee_allowances_employee_profile_id_fkey" FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "overtime_approvals" ADD CONSTRAINT "overtime_approvals_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "overtime_approvals" ADD CONSTRAINT "overtime_approvals_employee_profile_id_fkey" FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "overtime_approvals" ADD CONSTRAINT "overtime_approvals_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "employee_shifts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "overtime_approvals" ADD CONSTRAINT "overtime_approvals_payroll_slip_id_fkey" FOREIGN KEY ("payroll_slip_id") REFERENCES "payroll_slips"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "payroll_slip_lines" ADD CONSTRAINT "payroll_slip_lines_allowance_id_fkey" FOREIGN KEY ("allowance_id") REFERENCES "employee_allowances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- After approval a month is frozen, and so is the overtime its payslips paid. Losing the plan's shift changes nothing that
-- was paid, so that stays possible.
CREATE FUNCTION "overtime_approvals_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  before_slip UUID;
  after_slip UUID;
BEGIN
  IF TG_OP <> 'INSERT' THEN before_slip := OLD."payroll_slip_id"; END IF;
  IF TG_OP <> 'DELETE' THEN after_slip := NEW."payroll_slip_id"; END IF;
  IF TG_OP = 'UPDATE' AND NEW."shift_id" IS NULL AND OLD."shift_id" IS NOT NULL
     AND to_jsonb(NEW) - 'shift_id' = to_jsonb(OLD) - 'shift_id' THEN
    RETURN NEW;
  END IF;
  IF EXISTS (
    SELECT 1 FROM "payroll_slips" s JOIN "payroll_periods" p ON p."id" = s."period_id"
    WHERE s."id" IN (before_slip, after_slip) AND p."status" IN ('APPROVED', 'CLOSED')
  ) THEN
    RAISE EXCEPTION 'Overtime paid in an approved month cannot change';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "overtime_approvals_frozen" BEFORE INSERT OR UPDATE OR DELETE ON "overtime_approvals"
  FOR EACH ROW EXECUTE FUNCTION "overtime_approvals_frozen"();

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('overtime.own', 'BRANCH', false),
  ('overtime.approve', 'BRANCH', false),
  ('allowance.record', 'BRANCH', false),
  ('allowance.approve', 'BRANCH', false),
  ('pay.extras.manage', 'ORG', false),
  ('notify.overtime', 'BRANCH', false);

-- The bell
ALTER TABLE "staff_notification_preferences" DROP CONSTRAINT "staff_notification_preferences_kind_chk";
ALTER TABLE "staff_notification_preferences" ADD CONSTRAINT "staff_notification_preferences_kind_chk"
  CHECK ("kind" IN ('subscriptions', 'leads', 'cash', 'whatsapp', 'attendance', 'leaves', 'followups', 'stock', 'payroll', 'contracts', 'bookings', 'expenses', 'people', 'feedback', 'tasks', 'shifts', 'targets', 'reviews', 'accounting', 'advances', 'overtime'));
