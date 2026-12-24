-- SUB-PLANS-01: Subscription settings → 9. Package policy (owner's reference "سياسة الباقات", 2026-12-24).
-- Both settings keep today's behaviour:
--   * plan_types_first (true): the add-member form shows the package types as cards first, then the packages of
--     the chosen type, as it does today. False shows one list of every package, grouped by type.
--   * overlap_by_type (false): no two subscriptions of a member overlap, as today. True lets subscriptions of
--     different package types run at the same time (gym and personal training); one of the same type starts the
--     day after the current one of that type ends.
--
-- Rollback (owner's yes first):
--   ALTER TABLE "subscription_settings" DROP COLUMN "plan_types_first", DROP COLUMN "overlap_by_type";
--   Subscriptions sold while overlap_by_type was on keep their dates and may overlap.

ALTER TABLE "subscription_settings"
  ADD COLUMN "plan_types_first" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "overlap_by_type" BOOLEAN NOT NULL DEFAULT false;
