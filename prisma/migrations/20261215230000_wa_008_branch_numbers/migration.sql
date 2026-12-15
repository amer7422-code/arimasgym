-- WA-008: a WhatsApp number can belong to a branch. That branch's automatic messages go out from it while it is
-- connected; the auto-send number covers everything else. Additive: existing numbers keep no branch, so sending
-- is unchanged until the owner assigns one.
--
-- Rollback:
--   ALTER TABLE "whatsapp_accounts" DROP CONSTRAINT "whatsapp_accounts_branch_id_fkey";
--   DROP INDEX "whatsapp_accounts_branch_id_idx";
--   ALTER TABLE "whatsapp_accounts" DROP COLUMN "branch_id";

-- AlterTable
ALTER TABLE "whatsapp_accounts" ADD COLUMN     "branch_id" UUID;

-- CreateIndex
CREATE INDEX "whatsapp_accounts_branch_id_idx" ON "whatsapp_accounts"("branch_id");

-- AddForeignKey
ALTER TABLE "whatsapp_accounts" ADD CONSTRAINT "whatsapp_accounts_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
