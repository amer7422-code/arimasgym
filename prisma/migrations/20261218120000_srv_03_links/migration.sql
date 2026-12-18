-- SRV-03: links between service bookings and the rest of the app (owner approval 2026-12-17, "اعتمد التوصيات").
--   * service_sales: a paid service sold on its own (extra freeze days, owner decision 4); invoices.source gains
--     SERVICE_SALE.
--   * service_uses.freeze_days_added: an included FREEZE_DAYS unit adds its days to the subscription.
--   * WhatsApp: template category BOOKING; automations BOOKING_CONFIRMED and BOOKING_REMINDER (off until the owner
--     turns them on with a template).
--   * permission_catalog: service.sell and notify.bookings (BRANCH); staff_notification_preferences may hold
--     'bookings'.
-- No existing row changes.
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('service.sell', 'notify.bookings');
--      DELETE FROM "staff_notification_preferences" WHERE "kind" = 'bookings'; then put back the kind check without it.
--   2. DELETE FROM "permission_catalog" WHERE "code" IN ('service.sell', 'notify.bookings');
--   3. DROP TABLE "service_sales"; ALTER TABLE "service_uses" DROP COLUMN "freeze_days_added"; put back the
--      service_uses_append_only function of SRV-02. (Freeze days already added to subscriptions stay.)
--   4. Enum values cannot be dropped in place: leave SERVICE_SALE, BOOKING, BOOKING_CONFIRMED and BOOKING_REMINDER,
--      or recreate the types after deleting rows that use them.
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

-- AlterEnum
ALTER TYPE "InvoiceSource" ADD VALUE 'SERVICE_SALE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "WhatsappAutomationTrigger" ADD VALUE 'BOOKING_CONFIRMED';
ALTER TYPE "WhatsappAutomationTrigger" ADD VALUE 'BOOKING_REMINDER';

-- AlterEnum
ALTER TYPE "WhatsappTemplateCategory" ADD VALUE 'BOOKING';

-- AlterTable
ALTER TABLE "service_uses" ADD COLUMN     "freeze_days_added" SMALLINT;

-- CreateTable
CREATE TABLE "service_sales" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "freeze_days_added" SMALLINT NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "discount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "invoice_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_sales_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "service_sales_invoice_id_key" ON "service_sales"("invoice_id");

-- CreateIndex
CREATE INDEX "service_sales_subscription_id_idx" ON "service_sales"("subscription_id");

-- CreateIndex
CREATE INDEX "service_sales_branch_id_created_at_idx" ON "service_sales"("branch_id", "created_at");

-- AddForeignKey
ALTER TABLE "service_sales" ADD CONSTRAINT "service_sales_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_sales" ADD CONSTRAINT "service_sales_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_sales" ADD CONSTRAINT "service_sales_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_sales" ADD CONSTRAINT "service_sales_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_sales" ADD CONSTRAINT "service_sales_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- SRV-03 checks.
ALTER TABLE "service_sales" ADD CONSTRAINT "service_sales_money_chk"
  CHECK ("price" >= 0 AND "discount" >= 0 AND "discount" <= "price" AND "total" = "price" - "discount");
ALTER TABLE "service_sales" ADD CONSTRAINT "service_sales_days_chk" CHECK ("freeze_days_added" BETWEEN 1 AND 365);
ALTER TABLE "service_sales" ADD CONSTRAINT "service_sales_invoice_chk" CHECK (("total" > 0) = ("invoice_id" IS NOT NULL));
ALTER TABLE "service_uses" ADD CONSTRAINT "service_uses_freeze_days_chk"
  CHECK ("freeze_days_added" IS NULL OR "freeze_days_added" BETWEEN 1 AND 365);

-- A use's added freeze days are set once, with the use.
CREATE OR REPLACE FUNCTION "service_uses_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'service_uses rows cannot be deleted';
  END IF;
  IF OLD."reversed_at" IS NOT NULL
     OR NEW."id" <> OLD."id" OR NEW."subscription_id" <> OLD."subscription_id" OR NEW."service_id" <> OLD."service_id"
     OR NEW."branch_id" <> OLD."branch_id" OR NEW."used_at" <> OLD."used_at" OR NEW."recorded_by_id" <> OLD."recorded_by_id"
     OR NEW."note" IS DISTINCT FROM OLD."note" OR NEW."booking_id" IS DISTINCT FROM OLD."booking_id"
     OR NEW."freeze_days_added" IS DISTINCT FROM OLD."freeze_days_added" THEN
    RAISE EXCEPTION 'service_uses rows are append-only; only a one-time reversal may change them';
  END IF;
  RETURN NEW;
END;
$$;

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('service.sell', 'BRANCH', false),
  ('notify.bookings', 'BRANCH', false);

-- The bell's new alert kind "bookings", with the employee exceptions of NOTIF-RBAC-01. No setting rows exist for
-- service.booking.read yet, so there is nothing to copy.
ALTER TABLE "staff_notification_preferences" DROP CONSTRAINT "staff_notification_preferences_kind_chk";
ALTER TABLE "staff_notification_preferences" ADD CONSTRAINT "staff_notification_preferences_kind_chk"
  CHECK ("kind" IN ('subscriptions', 'leads', 'cash', 'whatsapp', 'attendance', 'leaves', 'followups', 'stock', 'payroll', 'contracts', 'bookings'));
