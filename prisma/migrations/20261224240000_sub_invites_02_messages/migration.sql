-- SUB-INVITES-02: Subscription settings → 11. Invitation policy, phase 2 (owner's yes, 2026-12-24).
--   * Three WhatsApp automations, off like every automation until the owner turns one on with a template:
--     INVITE_CREATED (the pass to the guest), INVITE_VISITED (to the inviting member when the guest comes) and
--     INVITE_RATING (the rating link to the guest after the visit). A guest is not a member, so a message to a guest
--     goes only where staff recorded the guest's agreement (a GRANTED whatsapp_consents row).
--   * subscription_settings.invite_override_requests_enabled (off): staff without lead.invite.override may send an
--     override request with a reason; it waits in the approvals center for someone holding that permission.
--   * leads: the guest's rating of the visit (one link per visit, 1 to 5 stars and an optional note).
--   * invite_override_requests: the requests.
--
-- Rollback (before any request or rating exists):
--   DROP TABLE "invite_override_requests";
--   ALTER TABLE "leads" DROP CONSTRAINT "leads_rating_chk", DROP COLUMN "rating_token", DROP COLUMN "rating_score",
--     DROP COLUMN "rating_comment", DROP COLUMN "rated_at";
--   ALTER TABLE "subscription_settings" DROP COLUMN "invite_override_requests_enabled";
--   The enum values of "WhatsappAutomationTrigger" cannot be dropped in place; they stay unused.

ALTER TYPE "WhatsappAutomationTrigger" ADD VALUE IF NOT EXISTS 'INVITE_CREATED';
ALTER TYPE "WhatsappAutomationTrigger" ADD VALUE IF NOT EXISTS 'INVITE_VISITED';
ALTER TYPE "WhatsappAutomationTrigger" ADD VALUE IF NOT EXISTS 'INVITE_RATING';

ALTER TABLE "subscription_settings"
  ADD COLUMN "invite_override_requests_enabled" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "leads"
  ADD COLUMN "rating_token" VARCHAR(48),
  ADD COLUMN "rating_score" SMALLINT,
  ADD COLUMN "rating_comment" VARCHAR(500),
  ADD COLUMN "rated_at" TIMESTAMPTZ(6),
  ADD CONSTRAINT "leads_rating_chk" CHECK ("rating_score" IS NULL OR ("rating_score" BETWEEN 1 AND 5 AND "rated_at" IS NOT NULL));
CREATE UNIQUE INDEX "leads_rating_token_key" ON "leads"("rating_token");

CREATE TABLE "invite_override_requests" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "referred_by_member_id" UUID NOT NULL,
    "guest_name" VARCHAR(200) NOT NULL,
    "guest_phone" VARCHAR(20) NOT NULL,
    "invite" JSONB NOT NULL,
    "rules" VARCHAR(40)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(40)[],
    "message" VARCHAR(300) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "status" VARCHAR(10) NOT NULL DEFAULT 'PENDING',
    "requested_by_id" UUID NOT NULL,
    "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "decision_note" VARCHAR(500),
    "lead_id" UUID,
    CONSTRAINT "invite_override_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "invite_override_requests_status_chk" CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'))
);
CREATE INDEX "invite_override_requests_status_branch_id_idx" ON "invite_override_requests"("status", "branch_id");
ALTER TABLE "invite_override_requests" ADD CONSTRAINT "invite_override_requests_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "invite_override_requests" ADD CONSTRAINT "invite_override_requests_referred_by_member_id_fkey" FOREIGN KEY ("referred_by_member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
