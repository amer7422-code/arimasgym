-- SUB-TRANSFER-02: approval of transfers between members (owner said "ابدأ" on 2026-12-23 for the second PR of
-- section 3 of the subscription settings).
--   * subscription_settings: transfer_approval_required and transfer_approval_first_step, both false, so transfers
--     work as before until the owner turns approval on.
--   * subscription_transfer_requests: one row per transfer asked for while approval is required, with its status
--     and who approved or decided it. The transfer itself happens on the final approval.
--   * permission_catalog: subscription.transfer.approve_first and subscription.transfer.approve (BRANCH). The owner
--     holds both; other roles get them only from Roles.
-- No existing row, subscription or payment changes.
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('subscription.transfer.approve_first', 'subscription.transfer.approve');
--   2. DELETE FROM "permission_catalog" WHERE "code" IN ('subscription.transfer.approve_first', 'subscription.transfer.approve');
--   3. DROP TABLE "subscription_transfer_requests"; approved rows only point at transfers that stay in
--      subscription_transfers, but pending rows are lost.
--   4. ALTER TABLE "subscription_settings" DROP COLUMN "transfer_approval_required", DROP COLUMN "transfer_approval_first_step";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

-- AlterTable
ALTER TABLE "subscription_settings"
  ADD COLUMN "transfer_approval_required" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "transfer_approval_first_step" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "subscription_transfer_requests" (
    "id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "from_member_id" UUID NOT NULL,
    "to_member_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'PENDING_FINAL',
    "reason" VARCHAR(500),
    "fee" DECIMAL(12,2),
    "override_reason" VARCHAR(500),
    "overridden_rules" VARCHAR(40)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(40)[],
    "requested_by_id" UUID NOT NULL,
    "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "first_approved_by_id" UUID,
    "first_approved_at" TIMESTAMPTZ(6),
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "decision_note" VARCHAR(500),
    "transfer_id" UUID,

    CONSTRAINT "subscription_transfer_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "subscription_transfer_requests_status_chk" CHECK ("status" IN ('PENDING_FIRST', 'PENDING_FINAL', 'APPROVED', 'REJECTED', 'CANCELLED')),
    CONSTRAINT "subscription_transfer_requests_members_chk" CHECK ("from_member_id" <> "to_member_id"),
    CONSTRAINT "subscription_transfer_requests_fee_chk" CHECK ("fee" IS NULL OR "fee" >= 0),
    CONSTRAINT "subscription_transfer_requests_approved_chk" CHECK (("status" = 'APPROVED') = ("transfer_id" IS NOT NULL))
);

-- CreateIndex
CREATE UNIQUE INDEX "subscription_transfer_requests_transfer_id_key" ON "subscription_transfer_requests"("transfer_id");
CREATE INDEX "subscription_transfer_requests_subscription_id_status_idx" ON "subscription_transfer_requests"("subscription_id", "status");
CREATE INDEX "subscription_transfer_requests_status_branch_id_idx" ON "subscription_transfer_requests"("status", "branch_id");

-- AddForeignKey
ALTER TABLE "subscription_transfer_requests" ADD CONSTRAINT "subscription_transfer_requests_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subscription_transfer_requests" ADD CONSTRAINT "subscription_transfer_requests_from_member_id_fkey" FOREIGN KEY ("from_member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subscription_transfer_requests" ADD CONSTRAINT "subscription_transfer_requests_to_member_id_fkey" FOREIGN KEY ("to_member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subscription_transfer_requests" ADD CONSTRAINT "subscription_transfer_requests_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subscription_transfer_requests" ADD CONSTRAINT "subscription_transfer_requests_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "subscription_transfers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('subscription.transfer.approve_first', 'BRANCH', false),
  ('subscription.transfer.approve', 'BRANCH', false);
