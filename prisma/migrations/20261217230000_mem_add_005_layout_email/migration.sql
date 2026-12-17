-- MEM-ADD-005: the owner chooses which fields and buttons the add-member screen shows, and which fields are required.
-- The layout starts empty: every field and button keeps today's behaviour, and the new fields (email, invite code)
-- stay hidden until the owner shows them. A member may now be saved without a phone when the owner allows it, and
-- may have an email.
--
-- Rollback (only while no member has been saved without a phone):
--   ALTER TABLE "members" ALTER COLUMN "phone" SET NOT NULL;
--   ALTER TABLE "members" DROP COLUMN "email";
--   ALTER TABLE "subscription_settings" DROP COLUMN "add_member_layout";

ALTER TABLE "subscription_settings" ADD COLUMN "add_member_layout" JSONB NOT NULL DEFAULT '{}';

ALTER TABLE "members" ADD COLUMN "email" VARCHAR(254);
ALTER TABLE "members" ALTER COLUMN "phone" DROP NOT NULL;
