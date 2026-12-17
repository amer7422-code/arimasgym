-- HR-PAYROLL-05 (owner approval 2026-12-17, "ابنِ الرواتب", answering "build monthly payroll with this design?";
-- both open choices made settings at the owner's word "اجعلة قايل للتخصيص"): monthly payroll.
--   * payroll_settings: one row for the organization; day divisor (salary / 30 by default, or the month's days),
--     cash salaries paid outside the cash drawer by default (or from the paying branch's open drawer), automatic
--     deductions for unpaid leave and absence, whether staff see their own payslips, whether a bank or wallet
--     payment needs a reference number, and whether the reviewer may also approve (off).
--   * payroll_periods: one month of one paying branch, in its currency: calculated, reviewed, approved, closed.
--   * payroll_slips: one employee's payslip (personal and money data), frozen at approval; paid once.
--   * payroll_slip_lines: allowances, bonuses, deductions, adjustments and the automatic absence and unpaid-leave
--     deductions.
--   * ledger_accounts: 2100 Salaries payable (LIABILITY), 5100 Salaries expense (EXPENSE). Approval posts one
--     entry (debit 5100, credit 2100); each payment posts one (debit 2100, credit cash, bank or wallet), both
--     through LedgerService.
--   * permission_catalog: hr.payroll.read, calculate, review, disburse (BRANCH); hr.payroll.approve and
--     hr.payroll.manage (ORG); notify.payroll (BRANCH). No defaults outside the owner. staff_notification_preferences
--     may hold 'payroll'.
-- No existing row changes.
--
-- Rollback (only while no month has been approved; an approved month has journal entries, which never go):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" LIKE 'hr.payroll.%' OR "permission" = 'notify.payroll';
--      DELETE FROM "staff_notification_preferences" WHERE "kind" = 'payroll'; then put back the kind check without it.
--   2. DELETE FROM "permission_catalog" WHERE "code" LIKE 'hr.payroll.%' OR "code" = 'notify.payroll';
--   3. DROP TABLE "payroll_slip_lines", "payroll_slips", "payroll_periods", "payroll_settings";
--      DROP FUNCTION "payroll_lines_frozen"(), "payroll_slips_frozen"();
--      DROP TYPE "PayrollPeriodStatus", "PayrollLineKind", "PayrollDayDivisor", "PayrollCashSource";
--   4. DELETE FROM "ledger_accounts" WHERE "code" IN ('2100', '5100');   (only if no journal line uses them)
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed. Steps 3 and 4 can run after it.

-- CreateEnum
CREATE TYPE "PayrollPeriodStatus" AS ENUM ('CALCULATED', 'REVIEWED', 'APPROVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "PayrollLineKind" AS ENUM ('ALLOWANCE', 'BONUS', 'DEDUCTION', 'ADJUSTMENT', 'ABSENCE', 'UNPAID_LEAVE');

-- CreateEnum
CREATE TYPE "PayrollDayDivisor" AS ENUM ('THIRTY', 'MONTH_DAYS');

-- CreateEnum
CREATE TYPE "PayrollCashSource" AS ENUM ('OUTSIDE_DRAWER', 'OPEN_DRAWER');

-- CreateTable
CREATE TABLE "payroll_settings" (
    "id" SMALLINT NOT NULL DEFAULT 1,
    "day_divisor" "PayrollDayDivisor" NOT NULL DEFAULT 'THIRTY',
    "cash_source" "PayrollCashSource" NOT NULL DEFAULT 'OUTSIDE_DRAWER',
    "deduct_unpaid_leave" BOOLEAN NOT NULL DEFAULT true,
    "deduct_absence" BOOLEAN NOT NULL DEFAULT true,
    "staff_see_payslips" BOOLEAN NOT NULL DEFAULT true,
    "reference_required" BOOLEAN NOT NULL DEFAULT true,
    "reviewer_may_approve" BOOLEAN NOT NULL DEFAULT false,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payroll_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_periods" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "year" SMALLINT NOT NULL,
    "month" SMALLINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "PayrollPeriodStatus" NOT NULL DEFAULT 'CALCULATED',
    "day_divisor" "PayrollDayDivisor" NOT NULL,
    "total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "excluded" JSONB NOT NULL DEFAULT '[]',
    "calculated_by_id" UUID NOT NULL,
    "calculated_at" TIMESTAMPTZ(6) NOT NULL,
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "accrual_entry_id" UUID,
    "closed_at" TIMESTAMPTZ(6),
    "return_note" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_slips" (
    "id" UUID NOT NULL,
    "period_id" UUID NOT NULL,
    "employee_profile_id" UUID NOT NULL,
    "contract_version_id" UUID NOT NULL,
    "monthly_salary" DECIMAL(14,2) NOT NULL,
    "day_rate" DECIMAL(14,4) NOT NULL,
    "contract_days" SMALLINT NOT NULL,
    "base_pay" DECIMAL(14,2) NOT NULL,
    "additions" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "deductions" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "net" DECIMAL(14,2) NOT NULL,
    "paid_at" TIMESTAMPTZ(6),
    "paid_by_id" UUID,
    "payment_method" "PaymentMethod",
    "payment_reference" VARCHAR(80),
    "cash_session_id" UUID,
    "payment_entry_id" UUID,

    CONSTRAINT "payroll_slips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_slip_lines" (
    "id" UUID NOT NULL,
    "slip_id" UUID NOT NULL,
    "kind" "PayrollLineKind" NOT NULL,
    "auto" BOOLEAN NOT NULL DEFAULT false,
    "label" VARCHAR(80) NOT NULL,
    "days" SMALLINT,
    "amount" DECIMAL(14,2) NOT NULL,
    "reason" VARCHAR(300),
    "waived" BOOLEAN NOT NULL DEFAULT false,
    "waive_reason" VARCHAR(300),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_slip_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payroll_periods_accrual_entry_id_key" ON "payroll_periods"("accrual_entry_id");

-- CreateIndex
CREATE INDEX "payroll_periods_branch_id_status_idx" ON "payroll_periods"("branch_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_periods_branch_month_key" ON "payroll_periods"("branch_id", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_slips_payment_entry_id_key" ON "payroll_slips"("payment_entry_id");

-- CreateIndex
CREATE INDEX "payroll_slips_employee_profile_id_idx" ON "payroll_slips"("employee_profile_id");

-- CreateIndex
CREATE INDEX "payroll_slips_cash_session_id_idx" ON "payroll_slips"("cash_session_id");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_slips_period_employee_key" ON "payroll_slips"("period_id", "employee_profile_id");

-- CreateIndex
CREATE INDEX "payroll_slip_lines_slip_id_idx" ON "payroll_slip_lines"("slip_id");

-- AddForeignKey
ALTER TABLE "payroll_periods" ADD CONSTRAINT "payroll_periods_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_periods" ADD CONSTRAINT "payroll_periods_accrual_entry_id_fkey" FOREIGN KEY ("accrual_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_slips" ADD CONSTRAINT "payroll_slips_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "payroll_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_slips" ADD CONSTRAINT "payroll_slips_employee_profile_id_fkey" FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_slips" ADD CONSTRAINT "payroll_slips_cash_session_id_fkey" FOREIGN KEY ("cash_session_id") REFERENCES "cash_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_slips" ADD CONSTRAINT "payroll_slips_payment_entry_id_fkey" FOREIGN KEY ("payment_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_slip_lines" ADD CONSTRAINT "payroll_slip_lines_slip_id_fkey" FOREIGN KEY ("slip_id") REFERENCES "payroll_slips"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Ranges and the paid/unpaid shape of a payslip.
ALTER TABLE "payroll_periods" ADD CONSTRAINT "payroll_periods_month_range" CHECK ("year" BETWEEN 2000 AND 2100 AND "month" BETWEEN 1 AND 12);
ALTER TABLE "payroll_periods" ADD CONSTRAINT "payroll_periods_steps" CHECK (
  ("status" = 'CALCULATED' AND "approved_by_id" IS NULL AND "accrual_entry_id" IS NULL AND "closed_at" IS NULL)
  OR ("status" = 'REVIEWED' AND "reviewed_by_id" IS NOT NULL AND "approved_by_id" IS NULL AND "accrual_entry_id" IS NULL AND "closed_at" IS NULL)
  OR ("status" IN ('APPROVED', 'CLOSED') AND "reviewed_by_id" IS NOT NULL AND "approved_by_id" IS NOT NULL AND "approved_at" IS NOT NULL)
);
ALTER TABLE "payroll_slips" ADD CONSTRAINT "payroll_slips_payment" CHECK (
  ("paid_at" IS NULL AND "paid_by_id" IS NULL AND "payment_method" IS NULL AND "payment_entry_id" IS NULL AND "cash_session_id" IS NULL)
  OR ("paid_at" IS NOT NULL AND "paid_by_id" IS NOT NULL AND "payment_method" IN ('CASH', 'BANK_TRANSFER', 'MOBILE_WALLET') AND "payment_entry_id" IS NOT NULL)
);
ALTER TABLE "payroll_slips" ADD CONSTRAINT "payroll_slips_amounts" CHECK ("monthly_salary" >= 0 AND "base_pay" >= 0 AND "additions" >= 0 AND "deductions" >= 0 AND "contract_days" BETWEEN 0 AND 31);
ALTER TABLE "payroll_slip_lines" ADD CONSTRAINT "payroll_slip_lines_amount" CHECK ("amount" >= 0 OR "kind" = 'ADJUSTMENT');
ALTER TABLE "payroll_settings" ADD CONSTRAINT "payroll_settings_single_row" CHECK ("id" = 1);

-- After approval a month is frozen: its lines never change, and a payslip only gains its payment, once.
CREATE FUNCTION "payroll_lines_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  slip UUID;
  st "PayrollPeriodStatus";
BEGIN
  IF TG_OP = 'DELETE' THEN slip := OLD."slip_id"; ELSE slip := NEW."slip_id"; END IF;
  SELECT p."status" INTO st FROM "payroll_slips" s JOIN "payroll_periods" p ON p."id" = s."period_id" WHERE s."id" = slip;
  IF st IN ('APPROVED', 'CLOSED') THEN
    RAISE EXCEPTION 'Payroll lines of an approved month cannot change';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "payroll_slip_lines_frozen" BEFORE INSERT OR UPDATE OR DELETE ON "payroll_slip_lines"
  FOR EACH ROW EXECUTE FUNCTION "payroll_lines_frozen"();

CREATE FUNCTION "payroll_slips_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  st "PayrollPeriodStatus";
BEGIN
  SELECT "status" INTO st FROM "payroll_periods" WHERE "id" = OLD."period_id";
  IF st IN ('APPROVED', 'CLOSED') THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'A payslip of an approved month cannot be deleted';
    END IF;
    IF OLD."paid_at" IS NOT NULL
      OR NEW."period_id" <> OLD."period_id" OR NEW."employee_profile_id" <> OLD."employee_profile_id"
      OR NEW."contract_version_id" <> OLD."contract_version_id" OR NEW."monthly_salary" <> OLD."monthly_salary"
      OR NEW."day_rate" <> OLD."day_rate" OR NEW."contract_days" <> OLD."contract_days" OR NEW."base_pay" <> OLD."base_pay"
      OR NEW."additions" <> OLD."additions" OR NEW."deductions" <> OLD."deductions" OR NEW."net" <> OLD."net" THEN
      RAISE EXCEPTION 'A payslip of an approved month only records its payment, once';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "payroll_slips_frozen" BEFORE UPDATE OR DELETE ON "payroll_slips"
  FOR EACH ROW EXECUTE FUNCTION "payroll_slips_frozen"();

-- The owner's settings, with the owner's choices of 2026-12-17: salary / 30 and cash paid outside the drawer.
INSERT INTO "payroll_settings" ("id", "updated_at") VALUES (1, CURRENT_TIMESTAMP);

-- Two ledger accounts: approval owes the month's pay, payment settles it.
INSERT INTO "ledger_accounts" ("code", "name", "type") VALUES
  ('2100', 'Salaries payable', 'LIABILITY'),
  ('5100', 'Salaries expense', 'EXPENSE');

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('hr.payroll.read', 'BRANCH', false),
  ('hr.payroll.calculate', 'BRANCH', false),
  ('hr.payroll.review', 'BRANCH', false),
  ('hr.payroll.disburse', 'BRANCH', false),
  ('hr.payroll.approve', 'ORG', false),
  ('hr.payroll.manage', 'ORG', false),
  ('notify.payroll', 'BRANCH', false);

-- The bell's new alert kind "payroll" (months waiting for review, approval or payment).
ALTER TABLE "staff_notification_preferences" DROP CONSTRAINT "staff_notification_preferences_kind_chk";
ALTER TABLE "staff_notification_preferences" ADD CONSTRAINT "staff_notification_preferences_kind_chk"
  CHECK ("kind" IN ('subscriptions', 'leads', 'cash', 'whatsapp', 'attendance', 'leaves', 'followups', 'stock', 'payroll'));
