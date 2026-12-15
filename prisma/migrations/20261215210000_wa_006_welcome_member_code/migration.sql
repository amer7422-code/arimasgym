-- WA-006: the welcome message can carry the member's number as a QR image that reception scans at the door.
-- Additive only: one switch on whatsapp_automations (off by default) and one nullable column on
-- whatsapp_messages holding the member number to draw. The image itself is never stored.
--
-- Rollback:
--   ALTER TABLE "whatsapp_messages" DROP COLUMN "member_code";
--   ALTER TABLE "whatsapp_automations" DROP COLUMN "attach_member_code";

ALTER TABLE "whatsapp_automations" ADD COLUMN "attach_member_code" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "whatsapp_messages" ADD COLUMN "member_code" VARCHAR(32);
