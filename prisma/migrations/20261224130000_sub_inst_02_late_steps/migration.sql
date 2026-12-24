-- SUB-INST-02: Subscription settings → 7. Instalments and debt, phase 2 (owner approved on 2026-12-24): the steps for
-- a late instalment. Every step starts off. The door also stops counting the instalments not yet due as debt.
--
-- Rollback (in this order):
--   DROP INDEX "member_follow_ups_instalment_id_key";
--   ALTER TABLE "member_follow_ups" DROP COLUMN "instalment_id";
--   ALTER TABLE "subscription_settings" DROP COLUMN "instalment_grace_days", DROP COLUMN "instalment_follow_up",
--     DROP COLUMN "instalment_follow_up_days", DROP COLUMN "instalment_booking_block",
--     DROP COLUMN "instalment_booking_block_days", DROP COLUMN "instalment_entry_stop", DROP COLUMN "instalment_entry_stop_days";
--   DELETE FROM "role_permission_settings" WHERE "permission" = 'subscription.instalment.override';
--   DELETE FROM "permission_catalog" WHERE "code" = 'subscription.instalment.override';
--   (The previous release refuses to start while permission_catalog holds a code it does not know.)
--   The enum value "AccessReason"."INSTALMENT_OVERDUE" cannot be dropped in place; it stays unused.

ALTER TYPE "AccessReason" ADD VALUE IF NOT EXISTS 'INSTALMENT_OVERDUE';

ALTER TABLE "subscription_settings"
  ADD COLUMN "instalment_grace_days" SMALLINT NOT NULL DEFAULT 3,
  ADD COLUMN "instalment_follow_up" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "instalment_follow_up_days" SMALLINT NOT NULL DEFAULT 1,
  ADD COLUMN "instalment_booking_block" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "instalment_booking_block_days" SMALLINT NOT NULL DEFAULT 7,
  ADD COLUMN "instalment_entry_stop" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "instalment_entry_stop_days" SMALLINT NOT NULL DEFAULT 14,
  ADD CONSTRAINT "subscription_settings_instalment_grace_days_check" CHECK ("instalment_grace_days" BETWEEN 0 AND 60),
  ADD CONSTRAINT "subscription_settings_instalment_follow_up_days_check" CHECK ("instalment_follow_up_days" BETWEEN 1 AND 90),
  ADD CONSTRAINT "subscription_settings_instalment_booking_block_days_check" CHECK ("instalment_booking_block_days" BETWEEN 1 AND 180),
  ADD CONSTRAINT "subscription_settings_instalment_entry_stop_days_check" CHECK ("instalment_entry_stop_days" BETWEEN 1 AND 365);

-- The follow-up that a late instalment opened by itself, at most one per instalment. A reschedule replaces the
-- unpaid instalments, which clears the link; the new instalment may then open its own follow-up.
ALTER TABLE "member_follow_ups" ADD COLUMN "instalment_id" UUID;
ALTER TABLE "member_follow_ups" ADD CONSTRAINT "member_follow_ups_instalment_id_fkey"
  FOREIGN KEY ("instalment_id") REFERENCES "subscription_instalments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "member_follow_ups_instalment_id_key" ON "member_follow_ups"("instalment_id");

-- subscription.instalment.override: book for a member whose instalment is late past the booking block. The owner
-- holds it; other roles get it only from Roles.
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('subscription.instalment.override', 'BRANCH', false);
