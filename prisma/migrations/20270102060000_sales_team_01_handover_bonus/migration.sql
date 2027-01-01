-- SALES-TEAM-01: the sales team (owner picked the second batch of the sales plan on 2027-01-02, "ابنِ فريق المبيعات", after
-- being shown that it is built in code only and that nothing is pushed or merged before they approve).
--   * seller_handovers, seller_handover_subscriptions: who looked after which subscriptions, and who took them over, with
--     the reason. A sale stays with whoever made it: the reports and the targets read the first handover of a subscription
--     before its seller. Money collected before a handover keeps its commission; what comes in later is the new seller's.
--     Both tables start empty, so every figure stays as it is until the first handover.
--   * sales_targets.bonus: an optional bonus for a seller's own target. Null on every existing row.
--   * sales_target_bonuses: a bonus that a payslip holds, with what was sold for it. UNIQUE (target_id) is what keeps one
--     target from being paid for twice. Written when a payroll month is calculated, rebuilt with it, and frozen once the
--     month is approved. The payslip line uses the kind BONUS that payroll already has, so no enum changes. Payroll stays
--     the only way a bonus is paid, and LedgerService the only way into the books.
--   * permission_catalog: sales.team.read and sales.team.handover (BRANCH).
-- No existing row changes.
--
-- Rollback (only while no approved month holds a sales bonus; after a handover, the reports name the new seller for the
-- sales that were handed over):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('sales.team.read', 'sales.team.handover'); then the
--      same codes FROM "permission_catalog" ("code").
--   2. DELETE FROM "payroll_slip_lines" WHERE "kind" = 'BONUS' AND "auto"; then calculate the open months again.
--   3. DROP TABLE "sales_target_bonuses"; DROP FUNCTION "sales_target_bonuses_frozen"();
--      ALTER TABLE "sales_targets" DROP COLUMN "bonus";
--      DROP TABLE "seller_handover_subscriptions", "seller_handovers";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 1 comes before
-- the code rollback is deployed.

-- AlterTable
ALTER TABLE "sales_targets" ADD COLUMN "bonus" DECIMAL(12,2);
-- A branch is not paid a bonus; its sellers are.
ALTER TABLE "sales_targets" ADD CONSTRAINT "sales_targets_bonus_chk" CHECK ("bonus" IS NULL OR ("bonus" > 0 AND "seller_id" IS NOT NULL));

-- CreateTable
CREATE TABLE "sales_target_bonuses" (
    "id" UUID NOT NULL,
    "target_id" UUID NOT NULL,
    "payroll_slip_id" UUID NOT NULL,
    "sold" DECIMAL(14,2) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_target_bonuses_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "sales_target_bonuses_amount_chk" CHECK ("amount" > 0),
    CONSTRAINT "sales_target_bonuses_sold_chk" CHECK ("sold" > 0)
);

-- CreateTable
CREATE TABLE "seller_handovers" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "from_user_id" UUID NOT NULL,
    "to_user_id" UUID NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "subscriptions" INTEGER NOT NULL DEFAULT 0,
    "leads" INTEGER NOT NULL DEFAULT 0,
    "follow_ups" INTEGER NOT NULL DEFAULT 0,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_handovers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "seller_handovers_people_chk" CHECK ("from_user_id" <> "to_user_id"),
    CONSTRAINT "seller_handovers_counts_chk" CHECK ("subscriptions" >= 0 AND "leads" >= 0 AND "follow_ups" >= 0 AND "subscriptions" + "leads" + "follow_ups" > 0)
);

-- CreateTable
CREATE TABLE "seller_handover_subscriptions" (
    "handover_id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,

    CONSTRAINT "seller_handover_subscriptions_pkey" PRIMARY KEY ("handover_id", "subscription_id")
);

-- CreateIndex
-- No target is ever paid for twice.
CREATE UNIQUE INDEX "sales_target_bonuses_target_id_key" ON "sales_target_bonuses"("target_id");
CREATE INDEX "sales_target_bonuses_payroll_slip_id_idx" ON "sales_target_bonuses"("payroll_slip_id");
CREATE INDEX "seller_handovers_branch_id_created_at_idx" ON "seller_handovers"("branch_id", "created_at");
CREATE INDEX "seller_handover_subscriptions_subscription_id_idx" ON "seller_handover_subscriptions"("subscription_id");

-- AddForeignKey
ALTER TABLE "sales_target_bonuses" ADD CONSTRAINT "sales_target_bonuses_target_id_fkey" FOREIGN KEY ("target_id") REFERENCES "sales_targets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sales_target_bonuses" ADD CONSTRAINT "sales_target_bonuses_payroll_slip_id_fkey" FOREIGN KEY ("payroll_slip_id") REFERENCES "payroll_slips"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "seller_handovers" ADD CONSTRAINT "seller_handovers_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "seller_handovers" ADD CONSTRAINT "seller_handovers_from_user_id_fkey" FOREIGN KEY ("from_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "seller_handovers" ADD CONSTRAINT "seller_handovers_to_user_id_fkey" FOREIGN KEY ("to_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "seller_handovers" ADD CONSTRAINT "seller_handovers_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "seller_handover_subscriptions" ADD CONSTRAINT "seller_handover_subscriptions_handover_id_fkey" FOREIGN KEY ("handover_id") REFERENCES "seller_handovers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "seller_handover_subscriptions" ADD CONSTRAINT "seller_handover_subscriptions_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- After approval a month is frozen, and so is what its bonuses were earned on.
CREATE FUNCTION "sales_target_bonuses_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  slip UUID;
  st "PayrollPeriodStatus";
BEGIN
  IF TG_OP = 'DELETE' THEN slip := OLD."payroll_slip_id"; ELSE slip := NEW."payroll_slip_id"; END IF;
  SELECT p."status" INTO st FROM "payroll_slips" s JOIN "payroll_periods" p ON p."id" = s."period_id" WHERE s."id" = slip;
  IF st IN ('APPROVED', 'CLOSED') THEN
    RAISE EXCEPTION 'The sales bonuses of an approved month cannot change';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'A sales bonus is written again, never changed';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "sales_target_bonuses_frozen" BEFORE INSERT OR UPDATE OR DELETE ON "sales_target_bonuses"
  FOR EACH ROW EXECUTE FUNCTION "sales_target_bonuses_frozen"();

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('sales.team.read', 'BRANCH', false),
  ('sales.team.handover', 'BRANCH', false);
