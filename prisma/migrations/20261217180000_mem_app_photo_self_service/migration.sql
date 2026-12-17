-- MEM-APP-PHOTO (owner request 2026-12-17): a member may change their own photo from the member app, when the
-- owner turns it on in Settings > Customers and registration > Registration and identity. Off by default.
--
-- Rollback (after the code rollback or before it; the previous release does not read the column):
--   ALTER TABLE "subscription_settings" DROP COLUMN "member_photo_self_service";

-- AlterTable
ALTER TABLE "subscription_settings" ADD COLUMN "member_photo_self_service" BOOLEAN NOT NULL DEFAULT false;
