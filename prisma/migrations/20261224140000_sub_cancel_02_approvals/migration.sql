-- SUB-CANCEL-02: Subscription settings → 5. Refunds and cancellations: cancellations that need approval (owner
-- approved on 2026-12-24, "نعم"), on the same pattern as transfer approval (SUB-TRANSFER-02).
--   * subscription_settings: cancel_approval_required and cancel_approval_first_step, both false, so cancelling
--     works as before until the owner turns approval on.
--   * subscription_cancel_requests: one row per cancellation asked for while approval is required. The
--     subscription stays as it is until the final approval cancels it with the settings of that day.
--   * permission_catalog: subscription.cancel.approve_first and subscription.cancel.approve (BRANCH). The owner
--     holds both; other roles get them only from Roles.
-- No existing row, subscription or payment changes.
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('subscription.cancel.approve_first', 'subscription.cancel.approve');
--   2. DELETE FROM "permission_catalog" WHERE "code" IN ('subscription.cancel.approve_first', 'subscription.cancel.approve');
--   3. DROP TABLE "subscription_cancel_requests"; pending rows are lost, approved ones only record what happened.
--   4. ALTER TABLE "subscription_settings" DROP COLUMN "cancel_approval_required", DROP COLUMN "cancel_approval_first_step";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

-- AlterTable
ALTER TABLE "subscription_settings"
  ADD COLUMN "cancel_approval_required" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "cancel_approval_first_step" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "subscription_cancel_requests" (
    "id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'PENDING_FINAL',
    "reason" VARCHAR(500),
    "override_reason" VARCHAR(500),
    "overridden_rules" VARCHAR(40)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(40)[],
    "estimated_credit" DECIMAL(12,2) NOT NULL,
    "estimated_fee" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "first_approved_by_id" UUID,
    "first_approved_at" TIMESTAMPTZ(6),
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "decision_note" VARCHAR(500),

    CONSTRAINT "subscription_cancel_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "subscription_cancel_requests_status_chk" CHECK ("status" IN ('PENDING_FIRST', 'PENDING_FINAL', 'APPROVED', 'REJECTED', 'CANCELLED')),
    CONSTRAINT "subscription_cancel_requests_amounts_chk" CHECK ("estimated_credit" >= 0 AND "estimated_fee" >= 0)
);

-- CreateIndex
CREATE INDEX "subscription_cancel_requests_subscription_id_status_idx" ON "subscription_cancel_requests"("subscription_id", "status");
CREATE INDEX "subscription_cancel_requests_status_branch_id_idx" ON "subscription_cancel_requests"("status", "branch_id");

-- AddForeignKey
ALTER TABLE "subscription_cancel_requests" ADD CONSTRAINT "subscription_cancel_requests_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subscription_cancel_requests" ADD CONSTRAINT "subscription_cancel_requests_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subscription_cancel_requests" ADD CONSTRAINT "subscription_cancel_requests_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('subscription.cancel.approve_first', 'BRANCH', false),
  ('subscription.cancel.approve', 'BRANCH', false);
