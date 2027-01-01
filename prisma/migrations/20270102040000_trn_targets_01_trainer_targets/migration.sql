-- TRN-TARGETS-01: a monthly target for each trainer, with a bonus (owner chose the rule on 2027-01-01, "ابنِ الهدف مع مكافأة",
-- after being shown that it adds tables in code only and that nothing is pushed or merged before they approve).
--   * trainer_targets: how many sessions a trainer should give in a month, and optionally the percentage of the
--     subscriptions that end in it that should be renewed, and a bonus. What was done is never stored: it is counted from
--     the recorded sessions and the subscriptions. The table starts empty, so nothing shows until the first target.
--   * trainer_target_bonuses: a bonus that a payslip holds, with the figures it was earned on. UNIQUE (target_id) is what
--     keeps one target from being paid for twice. Written when a payroll month is calculated, rebuilt with it, and frozen
--     once the month is approved.
--   * The payslip line uses the kind BONUS that payroll already has, so no enum changes. Payroll stays the only way a
--     bonus is paid, and LedgerService the only way into the books.
--   * permission_catalog: trainer.target.own, trainer.target.read and trainer.target.manage (BRANCH).
-- No existing row changes.
--
-- Rollback (only while no approved month holds a trainer's bonus):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('trainer.target.own', 'trainer.target.read',
--      'trainer.target.manage'); then the same codes FROM "permission_catalog" ("code").
--   2. DELETE FROM "payroll_slip_lines" WHERE "kind" = 'BONUS' AND "auto"; then calculate the open months again.
--   3. DROP TABLE "trainer_target_bonuses", "trainer_targets"; DROP FUNCTION "trainer_target_bonuses_frozen"();
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 1 comes before
-- the code rollback is deployed.

-- CreateTable
CREATE TABLE "trainer_targets" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "trainer_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "sessions" INTEGER NOT NULL,
    "renewal_percent" INTEGER,
    "bonus" DECIMAL(12,2),
    "currency" CHAR(3) NOT NULL,
    "note" VARCHAR(300),
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "trainer_targets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "trainer_targets_month_chk" CHECK (EXTRACT(DAY FROM "month") = 1),
    CONSTRAINT "trainer_targets_sessions_chk" CHECK ("sessions" > 0),
    CONSTRAINT "trainer_targets_renewal_chk" CHECK ("renewal_percent" IS NULL OR "renewal_percent" BETWEEN 1 AND 100),
    CONSTRAINT "trainer_targets_bonus_chk" CHECK ("bonus" IS NULL OR "bonus" > 0)
);

-- CreateTable
CREATE TABLE "trainer_target_bonuses" (
    "id" UUID NOT NULL,
    "target_id" UUID NOT NULL,
    "payroll_slip_id" UUID NOT NULL,
    "sessions" INTEGER NOT NULL,
    "ended" INTEGER NOT NULL,
    "renewed" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trainer_target_bonuses_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "trainer_target_bonuses_amount_chk" CHECK ("amount" > 0),
    CONSTRAINT "trainer_target_bonuses_counts_chk" CHECK ("sessions" >= 0 AND "renewed" >= 0 AND "ended" >= "renewed")
);

-- CreateIndex
CREATE UNIQUE INDEX "trainer_targets_branch_id_trainer_id_month_key" ON "trainer_targets"("branch_id", "trainer_id", "month");
CREATE INDEX "trainer_targets_branch_id_month_idx" ON "trainer_targets"("branch_id", "month");
CREATE INDEX "trainer_targets_trainer_id_month_idx" ON "trainer_targets"("trainer_id", "month");
-- No target is ever paid for twice.
CREATE UNIQUE INDEX "trainer_target_bonuses_target_id_key" ON "trainer_target_bonuses"("target_id");
CREATE INDEX "trainer_target_bonuses_payroll_slip_id_idx" ON "trainer_target_bonuses"("payroll_slip_id");

-- AddForeignKey
ALTER TABLE "trainer_targets" ADD CONSTRAINT "trainer_targets_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "trainer_targets" ADD CONSTRAINT "trainer_targets_trainer_id_fkey" FOREIGN KEY ("trainer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "trainer_target_bonuses" ADD CONSTRAINT "trainer_target_bonuses_target_id_fkey" FOREIGN KEY ("target_id") REFERENCES "trainer_targets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "trainer_target_bonuses" ADD CONSTRAINT "trainer_target_bonuses_payroll_slip_id_fkey" FOREIGN KEY ("payroll_slip_id") REFERENCES "payroll_slips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- After approval a month is frozen, and so is what its bonuses were earned on.
CREATE FUNCTION "trainer_target_bonuses_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  slip UUID;
  st "PayrollPeriodStatus";
BEGIN
  IF TG_OP = 'DELETE' THEN slip := OLD."payroll_slip_id"; ELSE slip := NEW."payroll_slip_id"; END IF;
  SELECT p."status" INTO st FROM "payroll_slips" s JOIN "payroll_periods" p ON p."id" = s."period_id" WHERE s."id" = slip;
  IF st IN ('APPROVED', 'CLOSED') THEN
    RAISE EXCEPTION 'The trainer bonuses of an approved month cannot change';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'A trainer bonus is written again, never changed';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "trainer_target_bonuses_frozen" BEFORE INSERT OR UPDATE OR DELETE ON "trainer_target_bonuses"
  FOR EACH ROW EXECUTE FUNCTION "trainer_target_bonuses_frozen"();

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('trainer.target.own', 'BRANCH', false),
  ('trainer.target.read', 'BRANCH', false),
  ('trainer.target.manage', 'BRANCH', false);
