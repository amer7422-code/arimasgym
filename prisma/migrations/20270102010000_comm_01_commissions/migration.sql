-- COMM-01: commissions on collected money (owner chose the rule on 2027-01-01, "ابنِ العمولة عند التحصيل", after being shown
-- that it adds tables in code only and that nothing is pushed or merged before they approve).
--   * commission_rates: what a branch pays from one month on (user_id empty), and the exceptions of one person. A
--     percentage of what is collected for subscriptions, renewals, the shop and services, and an amount for each trainer
--     session. Nothing is paid until a branch has a row that is active, so the table starts empty.
--   * commission_entries: what a payslip holds, one row for each payment collected or released and each trainer session
--     done or taken back. UNIQUE (source_type, source_id) is what keeps one payment from being paid for twice. Written when
--     a payroll month is calculated, rebuilt with it, and frozen once the month is approved.
--   * PayrollLineKind gains COMMISSION: an automatic line that, like an adjustment, may be negative (money given back).
--     Payroll stays the only way a commission is paid, and LedgerService the only way into the books.
--   * permission_catalog: commission.own, commission.read and commission.manage (BRANCH).
-- No existing row changes.
--
-- Rollback (only while no approved month holds a commission line):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('commission.own', 'commission.read',
--      'commission.manage'); then the same codes FROM "permission_catalog" ("code").
--   2. DELETE FROM "payroll_slip_lines" WHERE "kind"::text = 'COMMISSION'; then calculate the open months again.
--   3. DROP TABLE "commission_entries", "commission_rates"; DROP FUNCTION "commission_entries_frozen"();
--      then put back the CHECK "payroll_slip_lines_amount" without COMMISSION. The enum value can stay: nothing uses it.
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 1 comes before
-- the code rollback is deployed.

-- AlterEnum
ALTER TYPE "PayrollLineKind" ADD VALUE 'COMMISSION';

-- A value added here cannot be used before this migration is committed, so the check compares words.
ALTER TABLE "payroll_slip_lines" DROP CONSTRAINT "payroll_slip_lines_amount";
ALTER TABLE "payroll_slip_lines" ADD CONSTRAINT "payroll_slip_lines_amount"
  CHECK ("amount" >= 0 OR "kind"::text IN ('ADJUSTMENT', 'COMMISSION'));

-- CreateTable
CREATE TABLE "commission_rates" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "user_id" UUID,
    "from_month" DATE NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "subscriptions" DECIMAL(5,2),
    "renewals" DECIMAL(5,2),
    "shop" DECIMAL(5,2),
    "services" DECIMAL(5,2),
    "session_amount" DECIMAL(12,2),
    "currency" CHAR(3) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "commission_rates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "commission_rates_month_chk" CHECK (EXTRACT(DAY FROM "from_month") = 1),
    CONSTRAINT "commission_rates_percent_chk" CHECK (
      COALESCE("subscriptions", 0) BETWEEN 0 AND 100 AND COALESCE("renewals", 0) BETWEEN 0 AND 100
      AND COALESCE("shop", 0) BETWEEN 0 AND 100 AND COALESCE("services", 0) BETWEEN 0 AND 100
    ),
    CONSTRAINT "commission_rates_session_chk" CHECK ("session_amount" IS NULL OR "session_amount" >= 0)
);

-- CreateTable
CREATE TABLE "commission_entries" (
    "id" UUID NOT NULL,
    "payroll_slip_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "kind" VARCHAR(12) NOT NULL,
    "source_type" VARCHAR(12) NOT NULL,
    "source_id" UUID NOT NULL,
    "base" DECIMAL(12,2),
    "rate" DECIMAL(5,2),
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commission_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "commission_entries_month_chk" CHECK (EXTRACT(DAY FROM "month") = 1),
    CONSTRAINT "commission_entries_kind_chk" CHECK ("kind" IN ('SUBSCRIPTION', 'RENEWAL', 'SHOP', 'SERVICE', 'SESSION')),
    CONSTRAINT "commission_entries_source_chk" CHECK ("source_type" IN ('ALLOCATION', 'RELEASE', 'SESSION', 'SESSION_BACK'))
);

-- CreateIndex
CREATE INDEX "commission_rates_branch_id_from_month_idx" ON "commission_rates"("branch_id", "from_month");
CREATE INDEX "commission_rates_user_id_idx" ON "commission_rates"("user_id");
-- One row for the branch and one for each person in a month.
CREATE UNIQUE INDEX "commission_rates_branch_month_key" ON "commission_rates"("branch_id", "from_month") WHERE "user_id" IS NULL;
CREATE UNIQUE INDEX "commission_rates_user_month_key" ON "commission_rates"("branch_id", "from_month", "user_id") WHERE "user_id" IS NOT NULL;
-- No payment and no session is ever paid for twice.
CREATE UNIQUE INDEX "commission_entries_source_key" ON "commission_entries"("source_type", "source_id");
CREATE INDEX "commission_entries_payroll_slip_id_idx" ON "commission_entries"("payroll_slip_id");
CREATE INDEX "commission_entries_branch_id_month_idx" ON "commission_entries"("branch_id", "month");
CREATE INDEX "commission_entries_user_id_month_idx" ON "commission_entries"("user_id", "month");

-- AddForeignKey
ALTER TABLE "commission_rates" ADD CONSTRAINT "commission_rates_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "commission_rates" ADD CONSTRAINT "commission_rates_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "commission_entries" ADD CONSTRAINT "commission_entries_payroll_slip_id_fkey" FOREIGN KEY ("payroll_slip_id") REFERENCES "payroll_slips"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "commission_entries" ADD CONSTRAINT "commission_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "commission_entries" ADD CONSTRAINT "commission_entries_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- After approval a month is frozen, and so is what its commissions were made of.
CREATE FUNCTION "commission_entries_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  slip UUID;
  st "PayrollPeriodStatus";
BEGIN
  IF TG_OP = 'DELETE' THEN slip := OLD."payroll_slip_id"; ELSE slip := NEW."payroll_slip_id"; END IF;
  SELECT p."status" INTO st FROM "payroll_slips" s JOIN "payroll_periods" p ON p."id" = s."period_id" WHERE s."id" = slip;
  IF st IN ('APPROVED', 'CLOSED') THEN
    RAISE EXCEPTION 'Commissions of an approved month cannot change';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'A commission is written again, never changed';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "commission_entries_frozen" BEFORE INSERT OR UPDATE OR DELETE ON "commission_entries"
  FOR EACH ROW EXECUTE FUNCTION "commission_entries_frozen"();

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('commission.own', 'BRANCH', false),
  ('commission.read', 'BRANCH', false),
  ('commission.manage', 'BRANCH', false);
