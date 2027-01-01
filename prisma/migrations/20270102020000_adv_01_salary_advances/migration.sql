-- ADV-01: salary advances taken whole from the same month's salary (owner chose the rule on 2027-01-01, "ابنِ سلفة الشهر",
-- after being shown that it adds tables in code only and that nothing is pushed or merged before they approve).
--   * salary_advance_settings: what a branch allows. No row means switched off, so nothing changes until the owner turns it on.
--   * salary_advances: one row for each advance, from the request to the payslip it is taken from. Money moves only when it
--     is paid or given back, and each of the two has its journal entry and, in cash, its drawer.
--   * ledger_accounts 1110 "Staff advances": what the staff owe the club. An advance is not an expense.
--   * PayrollLineKind gains ADVANCE: an automatic line that takes the month's advances from the payslip.
--   * permission_catalog: advance.own, advance.read, advance.record, advance.approve, advance.pay, notify.advances (BRANCH)
--     and advance.settings.manage (ORG). The kind "advances" joins the bell's preferences.
-- No existing row changes. If the club already made an account 1110 of its own, this stops here and changes nothing.
--
-- Rollback (only while no advance was paid):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('advance.own', 'advance.read', 'advance.record',
--      'advance.approve', 'advance.pay', 'advance.settings.manage', 'notify.advances'); then the same codes FROM
--      "permission_catalog" ("code"). DELETE FROM "staff_notification_preferences" WHERE "kind" = 'advances'; then put back
--      the CHECK "staff_notification_preferences_kind_chk" without 'advances'.
--   2. DROP TABLE "salary_advances", "salary_advance_settings"; DROP FUNCTION "salary_advances_frozen"();
--      DELETE FROM "ledger_accounts" WHERE "code" = '1110'. The enum value can stay: nothing uses it.
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 1 comes before
-- the code rollback is deployed.

-- AlterEnum
ALTER TYPE "PayrollLineKind" ADD VALUE 'ADVANCE';

INSERT INTO "ledger_accounts" ("code", "name", "name_ar", "type", "parent_code", "sort_order", "is_system") VALUES
  ('1110', 'Staff advances', 'سلف الموظفين', 'ASSET', '1', 55, true);

-- CreateTable
CREATE TABLE "salary_advance_settings" (
    "branch_id" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "max_percent" DECIMAL(5,2) NOT NULL DEFAULT 30,
    "max_per_month" SMALLINT NOT NULL DEFAULT 1,
    "from_day" SMALLINT NOT NULL DEFAULT 1,
    "until_day" SMALLINT NOT NULL DEFAULT 31,
    "staff_may_ask" BOOLEAN NOT NULL DEFAULT true,
    "reason_required" BOOLEAN NOT NULL DEFAULT false,
    "reference_required" BOOLEAN NOT NULL DEFAULT true,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "salary_advance_settings_pkey" PRIMARY KEY ("branch_id"),
    CONSTRAINT "salary_advance_settings_percent_chk" CHECK ("max_percent" > 0 AND "max_percent" <= 100),
    CONSTRAINT "salary_advance_settings_times_chk" CHECK ("max_per_month" BETWEEN 1 AND 31),
    CONSTRAINT "salary_advance_settings_days_chk" CHECK ("from_day" >= 1 AND "until_day" <= 31 AND "from_day" <= "until_day")
);

-- CreateTable
CREATE TABLE "salary_advances" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "employee_profile_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "reason" VARCHAR(500),
    "status" VARCHAR(10) NOT NULL DEFAULT 'PENDING',
    "requested_by_id" UUID NOT NULL,
    "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "decision_note" VARCHAR(500),
    "method" "PaymentMethod",
    "reference" VARCHAR(80),
    "paid_by_id" UUID,
    "paid_at" TIMESTAMPTZ(6),
    "cash_session_id" UUID,
    "entry_id" UUID,
    "return_method" "PaymentMethod",
    "return_reason" VARCHAR(500),
    "returned_by_id" UUID,
    "returned_at" TIMESTAMPTZ(6),
    "return_cash_session_id" UUID,
    "return_entry_id" UUID,
    "payroll_slip_id" UUID,

    CONSTRAINT "salary_advances_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "salary_advances_month_chk" CHECK (EXTRACT(DAY FROM "month") = 1),
    CONSTRAINT "salary_advances_amount_chk" CHECK ("amount" > 0),
    CONSTRAINT "salary_advances_method_chk" CHECK (
      ("method" IS NULL OR "method" IN ('CASH', 'BANK_TRANSFER', 'MOBILE_WALLET'))
      AND ("return_method" IS NULL OR "return_method" IN ('CASH', 'BANK_TRANSFER', 'MOBILE_WALLET'))
    ),
    CONSTRAINT "salary_advances_status_chk" CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'PAID', 'RETURNED')),
    -- Money is posted exactly when the advance is paid, and given back exactly when it is returned.
    CONSTRAINT "salary_advances_paid_chk" CHECK (
      ("status" IN ('PAID', 'RETURNED')) = ("entry_id" IS NOT NULL)
      AND ("entry_id" IS NOT NULL) = ("method" IS NOT NULL)
      AND ("entry_id" IS NOT NULL) = ("paid_at" IS NOT NULL)
    ),
    CONSTRAINT "salary_advances_returned_chk" CHECK (
      ("status" = 'RETURNED') = ("return_entry_id" IS NOT NULL)
      AND ("return_entry_id" IS NOT NULL) = ("return_method" IS NOT NULL)
      AND ("return_entry_id" IS NOT NULL) = ("returned_at" IS NOT NULL)
    ),
    -- Cash names the drawer it left or went back to; no other method does.
    CONSTRAINT "salary_advances_drawer_chk" CHECK (("method" IS NOT NULL AND "method" = 'CASH') = ("cash_session_id" IS NOT NULL)),
    CONSTRAINT "salary_advances_return_drawer_chk" CHECK (("return_method" IS NOT NULL AND "return_method" = 'CASH') = ("return_cash_session_id" IS NOT NULL)),
    -- Only money the employee still owes is taken from a payslip.
    CONSTRAINT "salary_advances_slip_chk" CHECK ("payroll_slip_id" IS NULL OR "status" = 'PAID')
);

-- CreateIndex
CREATE UNIQUE INDEX "salary_advances_entry_id_key" ON "salary_advances"("entry_id");
CREATE UNIQUE INDEX "salary_advances_return_entry_id_key" ON "salary_advances"("return_entry_id");
CREATE INDEX "salary_advances_branch_id_month_idx" ON "salary_advances"("branch_id", "month");
CREATE INDEX "salary_advances_employee_profile_id_month_idx" ON "salary_advances"("employee_profile_id", "month");
CREATE INDEX "salary_advances_status_branch_id_idx" ON "salary_advances"("status", "branch_id");
CREATE INDEX "salary_advances_payroll_slip_id_idx" ON "salary_advances"("payroll_slip_id");
CREATE INDEX "salary_advances_cash_session_id_idx" ON "salary_advances"("cash_session_id");
CREATE INDEX "salary_advances_return_cash_session_id_idx" ON "salary_advances"("return_cash_session_id");

-- AddForeignKey
ALTER TABLE "salary_advance_settings" ADD CONSTRAINT "salary_advance_settings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "salary_advances" ADD CONSTRAINT "salary_advances_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "salary_advances" ADD CONSTRAINT "salary_advances_employee_profile_id_fkey" FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "salary_advances" ADD CONSTRAINT "salary_advances_cash_session_id_fkey" FOREIGN KEY ("cash_session_id") REFERENCES "cash_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "salary_advances" ADD CONSTRAINT "salary_advances_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "salary_advances" ADD CONSTRAINT "salary_advances_return_cash_session_id_fkey" FOREIGN KEY ("return_cash_session_id") REFERENCES "cash_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "salary_advances" ADD CONSTRAINT "salary_advances_return_entry_id_fkey" FOREIGN KEY ("return_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "salary_advances" ADD CONSTRAINT "salary_advances_payroll_slip_id_fkey" FOREIGN KEY ("payroll_slip_id") REFERENCES "payroll_slips"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- After approval a month is frozen, and so are the advances its payslips took.
CREATE FUNCTION "salary_advances_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  before_slip UUID;
  after_slip UUID;
BEGIN
  IF TG_OP <> 'INSERT' THEN before_slip := OLD."payroll_slip_id"; END IF;
  IF TG_OP <> 'DELETE' THEN after_slip := NEW."payroll_slip_id"; END IF;
  IF EXISTS (
    SELECT 1 FROM "payroll_slips" s JOIN "payroll_periods" p ON p."id" = s."period_id"
    WHERE s."id" IN (before_slip, after_slip) AND p."status" IN ('APPROVED', 'CLOSED')
  ) THEN
    RAISE EXCEPTION 'An advance taken from an approved month cannot change';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "salary_advances_frozen" BEFORE INSERT OR UPDATE OR DELETE ON "salary_advances"
  FOR EACH ROW EXECUTE FUNCTION "salary_advances_frozen"();

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('advance.own', 'BRANCH', false),
  ('advance.read', 'BRANCH', false),
  ('advance.record', 'BRANCH', false),
  ('advance.approve', 'BRANCH', false),
  ('advance.pay', 'BRANCH', false),
  ('advance.settings.manage', 'ORG', false),
  ('notify.advances', 'BRANCH', false);

-- The bell
ALTER TABLE "staff_notification_preferences" DROP CONSTRAINT "staff_notification_preferences_kind_chk";
ALTER TABLE "staff_notification_preferences" ADD CONSTRAINT "staff_notification_preferences_kind_chk"
  CHECK ("kind" IN ('subscriptions', 'leads', 'cash', 'whatsapp', 'attendance', 'leaves', 'followups', 'stock', 'payroll', 'contracts', 'bookings', 'expenses', 'people', 'feedback', 'tasks', 'shifts', 'targets', 'reviews', 'accounting', 'advances'));
