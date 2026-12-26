-- TARGETS-01: monthly sales targets (owner approved the build on 2026-12-26, "ابنِ أهداف المبيعات", after being shown that it
-- adds a table in code only and that nothing is pushed or merged before they approve).
--   * sales_targets: what a branch (seller_id empty) or one of its sellers should sell in one calendar month, in the
--     branch's currency when it was written. counts: every sale, or one kind only. What was sold is not stored here; it is
--     counted from the invoices with the query of the sellers report. No commission, and nothing in the ledger.
--   * permission_catalog: target.own, target.read, target.manage and notify.targets (BRANCH).
--     staff_notification_preferences may hold 'targets'.
-- No existing row changes.
--
-- Rollback (the targets are lost, no sale is):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('target.own', 'target.read', 'target.manage',
--      'notify.targets'); then the same codes FROM "permission_catalog" ("code").
--   2. DELETE FROM "staff_notification_preferences" WHERE "kind" = 'targets'; then put back the kind check without it.
--   3. DROP TABLE "sales_targets";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 1 comes before
-- the code rollback is deployed.

-- CreateTable
CREATE TABLE "sales_targets" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "seller_id" UUID,
    "month" DATE NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "counts" VARCHAR(13) NOT NULL DEFAULT 'ALL',
    "note" VARCHAR(300),
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sales_targets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "sales_targets_amount_chk" CHECK ("amount" > 0),
    CONSTRAINT "sales_targets_month_chk" CHECK (EXTRACT(DAY FROM "month") = 1),
    CONSTRAINT "sales_targets_counts_chk" CHECK ("counts" IN ('ALL', 'SUBSCRIPTIONS', 'SHOP', 'SERVICES'))
);

-- CreateIndex
CREATE INDEX "sales_targets_branch_id_month_idx" ON "sales_targets"("branch_id", "month");
CREATE INDEX "sales_targets_seller_id_month_idx" ON "sales_targets"("seller_id", "month");
-- One target for the branch and one for each seller in a month.
CREATE UNIQUE INDEX "sales_targets_branch_month_key" ON "sales_targets"("branch_id", "month") WHERE "seller_id" IS NULL;
CREATE UNIQUE INDEX "sales_targets_seller_month_key" ON "sales_targets"("branch_id", "month", "seller_id") WHERE "seller_id" IS NOT NULL;

-- AddForeignKey
ALTER TABLE "sales_targets" ADD CONSTRAINT "sales_targets_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sales_targets" ADD CONSTRAINT "sales_targets_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('target.own', 'BRANCH', false),
  ('target.read', 'BRANCH', false),
  ('target.manage', 'BRANCH', false),
  ('notify.targets', 'BRANCH', false);

ALTER TABLE "staff_notification_preferences" DROP CONSTRAINT "staff_notification_preferences_kind_chk";
ALTER TABLE "staff_notification_preferences" ADD CONSTRAINT "staff_notification_preferences_kind_chk"
  CHECK ("kind" IN ('subscriptions', 'leads', 'cash', 'whatsapp', 'attendance', 'leaves', 'followups', 'stock', 'payroll', 'contracts', 'bookings', 'expenses', 'people', 'feedback', 'tasks', 'shifts', 'targets'));
