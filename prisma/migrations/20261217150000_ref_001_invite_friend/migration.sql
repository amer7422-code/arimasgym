-- REF-001 (owner requests 2026-12-17): invite a friend.
--   leads.referred_by_member_id    the member who invited this friend; set to null if that member is ever removed.
--   leads.invite_*                 the friend's one-visit pass (shown as a QR code and a barcode), when it ends, when
--                                  it was used, and the inviter's subscription it was counted against.
--   leads.reward_*                 the free days the inviter got when the friend's first paid subscription was sold.
--   access_decisions.lead_id       an invited friend's visit (method INVITE) names the lead, not a member.
--   subscription_settings          the feature is off until the owner turns it on; pass 7 days, reward 7 days.
-- plans.guest_passes and subscriptions.guest_passes_total (PKG-02 2a) already exist and now hold the invitations
-- a package grants.
--
-- Rollback (code first, since the previous release does not know the new enum values):
--   ALTER TABLE "subscription_settings" DROP CONSTRAINT "subscription_settings_invite_days_chk",
--     DROP COLUMN "invite_friend_enabled", DROP COLUMN "invite_valid_days", DROP COLUMN "referral_reward_days";
--   ALTER TABLE "access_decisions" DROP CONSTRAINT "access_decisions_lead_id_fkey";   (the table is append-only,
--     so the column stays; the previous release writes null there)
--   ALTER TABLE "leads" DROP CONSTRAINT "leads_invite_subscription_id_fkey",
--     DROP CONSTRAINT "leads_reward_subscription_id_fkey", DROP CONSTRAINT "leads_referred_by_member_id_fkey",
--     DROP COLUMN "invite_code", DROP COLUMN "invite_expires_at", DROP COLUMN "invite_used_at",
--     DROP COLUMN "invite_subscription_id", DROP COLUMN "reward_granted_at", DROP COLUMN "reward_days",
--     DROP COLUMN "reward_subscription_id", DROP COLUMN "referred_by_member_id";   (loses who invited whom)
--   Enum values cannot be dropped in PostgreSQL; INVITE and the INVITE_* reasons stay unused.

-- AlterEnum
ALTER TYPE "AccessReason" ADD VALUE 'INVITE_NOT_FOUND';
ALTER TYPE "AccessReason" ADD VALUE 'INVITE_EXPIRED';
ALTER TYPE "AccessReason" ADD VALUE 'INVITE_USED';
ALTER TYPE "AccessReason" ADD VALUE 'INVITE_CLOSED';

-- AlterEnum
ALTER TYPE "CheckInMethod" ADD VALUE 'INVITE';

-- AlterTable
ALTER TABLE "access_decisions" ADD COLUMN "lead_id" UUID;

-- AlterTable
ALTER TABLE "leads" ADD COLUMN "invite_code" VARCHAR(16),
ADD COLUMN "invite_expires_at" TIMESTAMPTZ(6),
ADD COLUMN "invite_subscription_id" UUID,
ADD COLUMN "invite_used_at" TIMESTAMPTZ(6),
ADD COLUMN "referred_by_member_id" UUID,
ADD COLUMN "reward_days" SMALLINT,
ADD COLUMN "reward_granted_at" TIMESTAMPTZ(6),
ADD COLUMN "reward_subscription_id" UUID;

-- AlterTable
ALTER TABLE "subscription_settings" ADD COLUMN "invite_friend_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "invite_valid_days" SMALLINT NOT NULL DEFAULT 7,
ADD COLUMN "referral_reward_days" SMALLINT NOT NULL DEFAULT 7;

ALTER TABLE "subscription_settings" ADD CONSTRAINT "subscription_settings_invite_days_chk"
  CHECK ("invite_valid_days" BETWEEN 1 AND 90 AND "referral_reward_days" BETWEEN 0 AND 90);

-- CreateIndex
CREATE INDEX "access_decisions_lead_id_idx" ON "access_decisions"("lead_id");

-- CreateIndex
CREATE UNIQUE INDEX "leads_invite_code_key" ON "leads"("invite_code");

-- CreateIndex
CREATE INDEX "leads_referred_by_member_id_idx" ON "leads"("referred_by_member_id");

-- CreateIndex
CREATE INDEX "leads_invite_subscription_id_idx" ON "leads"("invite_subscription_id");

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_referred_by_member_id_fkey" FOREIGN KEY ("referred_by_member_id") REFERENCES "members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_invite_subscription_id_fkey" FOREIGN KEY ("invite_subscription_id") REFERENCES "subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_reward_subscription_id_fkey" FOREIGN KEY ("reward_subscription_id") REFERENCES "subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_decisions" ADD CONSTRAINT "access_decisions_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
