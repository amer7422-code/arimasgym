-- SUB-INST-01: subscription settings section 7, instalments and debt (phase 1).
--   * subscription_settings: the instalment switches and limits. Everything is off until the owner turns it on.
--   * plans: a package's own minimum first payment (null = the settings' minimum).
--   * subscription_instalments: the dated parts of a sale on instalments.
--   * WhatsappAutomationTrigger: INSTALMENT_DUE_SOON, INSTALMENT_OVERDUE. Like every automation they stay off until
--     the owner picks a template and turns them on.
--   * permission_catalog: subscription.instalment.sell and subscription.instalment.reschedule (BRANCH). The owner
--     holds them; other roles get them only from Roles.
--
-- Rollback, in this order:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('subscription.instalment.sell', 'subscription.instalment.reschedule');
--   2. DELETE FROM "permission_catalog" WHERE "code" IN ('subscription.instalment.sell', 'subscription.instalment.reschedule');
--   3. DELETE FROM "whatsapp_automations" WHERE "trigger" IN ('INSTALMENT_DUE_SOON', 'INSTALMENT_OVERDUE');
--   4. DROP TABLE "subscription_instalments"; then drop the new columns of plans and subscription_settings.
--   Enum values cannot be dropped in place: leave INSTALMENT_DUE_SOON, INSTALMENT_OVERDUE and the template
--   category INSTALMENT (delete any template of that category first).
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

-- AlterEnum
ALTER TYPE "WhatsappAutomationTrigger" ADD VALUE 'INSTALMENT_DUE_SOON';
ALTER TYPE "WhatsappAutomationTrigger" ADD VALUE 'INSTALMENT_OVERDUE';
ALTER TYPE "WhatsappTemplateCategory" ADD VALUE 'INSTALMENT';

-- AlterTable
ALTER TABLE "subscription_settings"
  ADD COLUMN "instalments_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "instalment_max_count" SMALLINT NOT NULL DEFAULT 3,
  ADD COLUMN "instalment_interval_days" SMALLINT NOT NULL DEFAULT 30,
  ADD COLUMN "instalment_min_first_type" VARCHAR(8) NOT NULL DEFAULT 'FIXED',
  ADD COLUMN "instalment_min_first_value" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "instalment_early_pay" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "instalment_bell" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "instalment_remind_days" SMALLINT NOT NULL DEFAULT 3,
  ADD COLUMN "instalment_overdue_banner" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "subscription_settings"
  ADD CONSTRAINT "subscription_settings_instalment_max_count_chk" CHECK ("instalment_max_count" BETWEEN 2 AND 24),
  ADD CONSTRAINT "subscription_settings_instalment_interval_days_chk" CHECK ("instalment_interval_days" BETWEEN 1 AND 365),
  ADD CONSTRAINT "subscription_settings_instalment_min_first_type_chk" CHECK ("instalment_min_first_type" IN ('FIXED', 'PERCENT')),
  ADD CONSTRAINT "subscription_settings_instalment_min_first_value_chk" CHECK ("instalment_min_first_value" >= 0 AND ("instalment_min_first_type" <> 'PERCENT' OR "instalment_min_first_value" <= 100)),
  ADD CONSTRAINT "subscription_settings_instalment_remind_days_chk" CHECK ("instalment_remind_days" BETWEEN 0 AND 60);

ALTER TABLE "plans"
  ADD COLUMN "instalment_min_first_type" VARCHAR(8),
  ADD COLUMN "instalment_min_first_value" DECIMAL(12,2);

ALTER TABLE "plans"
  ADD CONSTRAINT "plans_instalment_min_first_chk" CHECK (
    ("instalment_min_first_type" IS NULL AND "instalment_min_first_value" IS NULL)
    OR ("instalment_min_first_type" IN ('FIXED', 'PERCENT') AND "instalment_min_first_value" >= 0
        AND ("instalment_min_first_type" <> 'PERCENT' OR "instalment_min_first_value" <= 100))
  );

-- CreateTable
CREATE TABLE "subscription_instalments" (
    "id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "seq" SMALLINT NOT NULL,
    "due_date" DATE NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_instalments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "subscription_instalments_amount_chk" CHECK ("amount" > 0),
    CONSTRAINT "subscription_instalments_seq_chk" CHECK ("seq" >= 1)
);

-- CreateIndex
CREATE UNIQUE INDEX "subscription_instalments_subscription_id_seq_key" ON "subscription_instalments"("subscription_id", "seq");

-- CreateIndex
CREATE INDEX "subscription_instalments_due_date_idx" ON "subscription_instalments"("due_date");

-- AddForeignKey
ALTER TABLE "subscription_instalments" ADD CONSTRAINT "subscription_instalments_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('subscription.instalment.sell', 'BRANCH', false),
  ('subscription.instalment.reschedule', 'BRANCH', false);
