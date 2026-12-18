-- SRV-04: bookings made by members in the member app (owner's "اعتمد التوصيات", 2026-12-17, recommendation 5:
-- an app booking waits for reception to confirm it).
--
-- A booking made in the app has no staff member behind it, so created_by_id may be empty for those only; a member
-- may also cancel their own upcoming booking from the app, recorded as cancelled_by_member.
--
-- Rollback (only while no app booking exists):
--   ALTER TABLE "service_bookings" DROP CONSTRAINT "service_bookings_created_by";
--   ALTER TABLE "service_bookings" DROP CONSTRAINT "service_bookings_cancel";
--   ALTER TABLE "service_bookings" ADD CONSTRAINT "service_bookings_cancel" CHECK (
--     ("status" = 'CANCELLED') = ("cancelled_at" IS NOT NULL)
--     AND ("cancelled_at" IS NULL OR ("cancelled_by_id" IS NOT NULL AND length(btrim("cancel_reason")) > 0)));
--   ALTER TABLE "service_bookings" DROP COLUMN "cancelled_by_member";
--   ALTER TABLE "service_bookings" ALTER COLUMN "created_by_id" SET NOT NULL;

ALTER TABLE "service_bookings" ALTER COLUMN "created_by_id" DROP NOT NULL;
ALTER TABLE "service_bookings" ADD COLUMN "cancelled_by_member" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "service_bookings" ADD CONSTRAINT "service_bookings_created_by" CHECK (
  "created_by_id" IS NOT NULL OR ("source" = 'MEMBER_APP' AND "member_id" IS NOT NULL)
);

ALTER TABLE "service_bookings" DROP CONSTRAINT "service_bookings_cancel";
ALTER TABLE "service_bookings" ADD CONSTRAINT "service_bookings_cancel" CHECK (
  ("status" = 'CANCELLED') = ("cancelled_at" IS NOT NULL)
  AND ("cancelled_at" IS NULL OR (
    (("cancelled_by_id" IS NOT NULL) <> "cancelled_by_member")
    AND length(btrim("cancel_reason")) > 0
  ))
  AND (NOT "cancelled_by_member" OR ("source" = 'MEMBER_APP' AND "member_id" IS NOT NULL))
);
