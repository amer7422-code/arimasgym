-- REF-001 (owner request 2026-12-17): invite a friend. A lead can record the member who invited them.
--   leads.referred_by_member_id  nullable; set to null if that member is ever removed.
--
-- Rollback:
--   ALTER TABLE "leads" DROP CONSTRAINT "leads_referred_by_member_id_fkey";
--   DROP INDEX "leads_referred_by_member_id_idx";
--   ALTER TABLE "leads" DROP COLUMN "referred_by_member_id";   (loses who invited whom)
-- The previous release does not read the column, so the rollback can run before or after the code rollback.

ALTER TABLE "leads" ADD COLUMN "referred_by_member_id" UUID;

CREATE INDEX "leads_referred_by_member_id_idx" ON "leads"("referred_by_member_id");

ALTER TABLE "leads" ADD CONSTRAINT "leads_referred_by_member_id_fkey" FOREIGN KEY ("referred_by_member_id") REFERENCES "members"("id") ON DELETE SET NULL ON UPDATE CASCADE;
