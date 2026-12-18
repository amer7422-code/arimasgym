-- SRV-02 (owner approval 2026-12-17, "اعتمد التوصيات", the four-phase services plan and its eight decisions):
-- phase 2, appointments and bookings with payment.
--   * service_bookings: a booking of a service at a branch for a member, or for a walk-in recorded as a lead
--     (decision 7), with an optional specialist, its times, and either a free unit from a package (held while upcoming,
--     used at completion or no-show, given back on cancel; decision 2) or a price paid at arrival or at booking
--     (a Settings choice, at arrival by default; decision 1). Bookings from the member app wait for reception
--     (status PENDING; decision 5; the app itself is phase 4).
--   * service_specialists: staff who perform a service.
--   * subscription_service_balances.reserved: units held by upcoming bookings; used + reserved never exceeds total.
--   * service_uses.booking_id: the booking a use came from.
--   * invoices/payments.service_booking_id, invoice source SERVICE_BOOKING: a paid booking's invoice and money. A
--     walk-in's have no member, so the "member or point-of-sale sale" checks now also accept a service booking.
--   * ledger_accounts 4200 "Service revenue" (decision 8). Cancelling a paid booking issues a credit note and needs the
--     refund permission (decision 3).
--   * permission_catalog: service.booking.read, service.booking.own, service.booking.manage, service.booking.complete,
--     service.booking.refund (all BRANCH). No role_permission_settings rows.
-- No existing row changes: existing balances get reserved 0, existing invoices and payments keep their values.
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" LIKE 'service.booking.%';
--   2. DELETE FROM "permission_catalog" WHERE "code" LIKE 'service.booking.%';
--   3. Only when no booking has money: DELETE FROM "ledger_accounts" WHERE "code" = '4200';
--   4. ALTER TABLE "invoices" DROP CONSTRAINT "invoices_member_or_pos_sale_or_booking_chk",
--      DROP CONSTRAINT "invoices_service_booking_source_chk", DROP COLUMN "service_booking_id";
--      ALTER TABLE "invoices" ADD CONSTRAINT "invoices_member_or_pos_sale_chk" CHECK ("member_id" IS NOT NULL OR "pos_sale_id" IS NOT NULL);
--      ALTER TABLE "payments" DROP CONSTRAINT "payments_member_or_pos_sale_or_booking_chk", DROP COLUMN "service_booking_id";
--      ALTER TABLE "payments" ADD CONSTRAINT "payments_member_or_pos_sale_chk" CHECK ("member_id" IS NOT NULL OR "pos_sale_id" IS NOT NULL);
--   5. Restore the SRV-01 trigger function; ALTER TABLE "service_uses" DROP COLUMN "booking_id";
--      ALTER TABLE "subscription_service_balances" DROP CONSTRAINT "subscription_service_balances_used", DROP COLUMN "reserved",
--      ADD CONSTRAINT "subscription_service_balances_used" CHECK ("total" BETWEEN 1 AND 999 AND "used" >= 0 AND "used" <= "total");
--   6. DROP TABLE "service_bookings", "service_specialists"; DROP TYPE "ServiceBookingStatus", "ServiceBookingSource".
--   The SERVICE_BOOKING invoice source value stays (PostgreSQL cannot drop an enum value); nothing uses it after step 4.
-- Step 2 comes before the code rollback is deployed (the previous release refuses unknown permission codes).

-- CreateEnum
CREATE TYPE "ServiceBookingStatus" AS ENUM ('PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "ServiceBookingSource" AS ENUM ('RECEPTION', 'MEMBER_APP');

-- AlterEnum
ALTER TYPE "InvoiceSource" ADD VALUE 'SERVICE_BOOKING';

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "service_booking_id" UUID;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "service_booking_id" UUID;

-- AlterTable
ALTER TABLE "service_uses" ADD COLUMN     "booking_id" UUID;

-- AlterTable
ALTER TABLE "subscription_service_balances" ADD COLUMN     "reserved" SMALLINT NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "service_specialists" (
    "service_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_specialists_pkey" PRIMARY KEY ("service_id","user_id")
);

-- CreateTable
CREATE TABLE "service_bookings" (
    "id" UUID NOT NULL,
    "booking_no" VARCHAR(32) NOT NULL,
    "branch_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "member_id" UUID,
    "lead_id" UUID,
    "specialist_id" UUID,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "blocked_until" TIMESTAMPTZ(6) NOT NULL,
    "status" "ServiceBookingStatus" NOT NULL DEFAULT 'CONFIRMED',
    "source" "ServiceBookingSource" NOT NULL DEFAULT 'RECEPTION',
    "subscription_id" UUID,
    "price" DECIMAL(12,2) NOT NULL,
    "discount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "note" VARCHAR(300),
    "confirmed_at" TIMESTAMPTZ(6),
    "confirmed_by_id" UUID,
    "completed_at" TIMESTAMPTZ(6),
    "completed_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ(6),
    "cancelled_by_id" UUID,
    "cancel_reason" VARCHAR(300),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "service_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "service_specialists_user_id_idx" ON "service_specialists"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "service_bookings_booking_no_key" ON "service_bookings"("booking_no");

-- CreateIndex
CREATE INDEX "service_bookings_branch_id_starts_at_idx" ON "service_bookings"("branch_id", "starts_at");

-- CreateIndex
CREATE INDEX "service_bookings_service_id_starts_at_idx" ON "service_bookings"("service_id", "starts_at");

-- CreateIndex
CREATE INDEX "service_bookings_specialist_id_starts_at_idx" ON "service_bookings"("specialist_id", "starts_at");

-- CreateIndex
CREATE INDEX "service_bookings_member_id_starts_at_idx" ON "service_bookings"("member_id", "starts_at");

-- CreateIndex
CREATE INDEX "service_bookings_lead_id_idx" ON "service_bookings"("lead_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_service_booking_id_key" ON "invoices"("service_booking_id");

-- CreateIndex
CREATE INDEX "payments_service_booking_id_idx" ON "payments"("service_booking_id");

-- CreateIndex
CREATE UNIQUE INDEX "service_uses_booking_id_key" ON "service_uses"("booking_id");

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_service_booking_id_fkey" FOREIGN KEY ("service_booking_id") REFERENCES "service_bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_service_booking_id_fkey" FOREIGN KEY ("service_booking_id") REFERENCES "service_bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_uses" ADD CONSTRAINT "service_uses_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "service_bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_specialists" ADD CONSTRAINT "service_specialists_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_specialists" ADD CONSTRAINT "service_specialists_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_bookings" ADD CONSTRAINT "service_bookings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_bookings" ADD CONSTRAINT "service_bookings_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_bookings" ADD CONSTRAINT "service_bookings_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_bookings" ADD CONSTRAINT "service_bookings_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_bookings" ADD CONSTRAINT "service_bookings_specialist_id_fkey" FOREIGN KEY ("specialist_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_bookings" ADD CONSTRAINT "service_bookings_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- Free units held by upcoming bookings never exceed what is left.
ALTER TABLE "subscription_service_balances" DROP CONSTRAINT "subscription_service_balances_used";
ALTER TABLE "subscription_service_balances" ADD CONSTRAINT "subscription_service_balances_used" CHECK (
  "total" BETWEEN 1 AND 999 AND "used" >= 0 AND "reserved" >= 0 AND "used" + "reserved" <= "total"
);

ALTER TABLE "service_bookings" ADD CONSTRAINT "service_bookings_who" CHECK (("member_id" IS NULL) <> ("lead_id" IS NULL));
ALTER TABLE "service_bookings" ADD CONSTRAINT "service_bookings_times" CHECK ("ends_at" > "starts_at" AND "blocked_until" >= "ends_at");
ALTER TABLE "service_bookings" ADD CONSTRAINT "service_bookings_money" CHECK (
  "price" >= 0 AND "discount" >= 0 AND "discount" <= "price" AND "total" = "price" - "discount"
);
-- A free unit is a member's, from their subscription, and costs nothing.
ALTER TABLE "service_bookings" ADD CONSTRAINT "service_bookings_free_unit" CHECK (
  "subscription_id" IS NULL OR ("member_id" IS NOT NULL AND "total" = 0)
);
ALTER TABLE "service_bookings" ADD CONSTRAINT "service_bookings_cancel" CHECK (
  ("status" = 'CANCELLED') = ("cancelled_at" IS NOT NULL)
  AND ("cancelled_at" IS NULL OR ("cancelled_by_id" IS NOT NULL AND length(btrim("cancel_reason")) > 0))
);
ALTER TABLE "service_bookings" ADD CONSTRAINT "service_bookings_completed" CHECK (
  ("status" IN ('COMPLETED', 'NO_SHOW')) = ("completed_at" IS NOT NULL)
);
ALTER TABLE "service_bookings" ADD CONSTRAINT "service_bookings_note" CHECK ("note" IS NULL OR length(btrim("note")) > 0);

-- A walk-in's booking invoice and money have no member: a member, a point-of-sale sale or a service booking.
ALTER TABLE "invoices" DROP CONSTRAINT "invoices_member_or_pos_sale_chk";
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_member_or_pos_sale_or_booking_chk"
  CHECK ("member_id" IS NOT NULL OR "pos_sale_id" IS NOT NULL OR "service_booking_id" IS NOT NULL);
-- Exactly the SERVICE_BOOKING invoices belong to a booking. (Compared as text: the enum value is added in this migration.)
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_service_booking_source_chk"
  CHECK (("source"::text = 'SERVICE_BOOKING') = ("service_booking_id" IS NOT NULL));
ALTER TABLE "payments" DROP CONSTRAINT "payments_member_or_pos_sale_chk";
ALTER TABLE "payments" ADD CONSTRAINT "payments_member_or_pos_sale_or_booking_chk"
  CHECK ("member_id" IS NOT NULL OR "pos_sale_id" IS NOT NULL OR "service_booking_id" IS NOT NULL);

-- The append-only rule for uses also covers the booking a use came from.
CREATE OR REPLACE FUNCTION "service_uses_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'service_uses rows cannot be deleted';
  END IF;
  IF OLD."reversed_at" IS NOT NULL
     OR NEW."id" <> OLD."id" OR NEW."subscription_id" <> OLD."subscription_id" OR NEW."service_id" <> OLD."service_id"
     OR NEW."branch_id" <> OLD."branch_id" OR NEW."used_at" <> OLD."used_at" OR NEW."recorded_by_id" <> OLD."recorded_by_id"
     OR NEW."note" IS DISTINCT FROM OLD."note" OR NEW."booking_id" IS DISTINCT FROM OLD."booking_id" THEN
    RAISE EXCEPTION 'service_uses rows are append-only; only a one-time reversal may change them';
  END IF;
  RETURN NEW;
END;
$$;

INSERT INTO "ledger_accounts" ("code", "name", "type") VALUES ('4200', 'Service revenue', 'REVENUE');

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('service.booking.read', 'BRANCH', false),
  ('service.booking.own', 'BRANCH', false),
  ('service.booking.manage', 'BRANCH', false),
  ('service.booking.complete', 'BRANCH', false),
  ('service.booking.refund', 'BRANCH', false);
