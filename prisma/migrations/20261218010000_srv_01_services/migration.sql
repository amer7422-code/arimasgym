-- SRV-01 (owner approval 2026-12-17, "اعتمد التوصيات", answering the four-phase services and bookings plan with its
-- eight suggestions): the services catalog and services included free in packages. This is phase 1; bookings,
-- availability and paid service sales come later. It builds the "2d" slice of PKG-02 (owner decisions D7-D10, D13).
--   * service_categories: organization-wide categories (unique name, case-insensitive).
--   * services: a service of the whole organization (branch_id null) or of one branch, with its kind (session or extra
--     freeze days), durations, capacity, price, picture, gender and display switches. Unique name per scope.
--   * service_branch_prices: the price of an organization-wide service at one branch, in the branch currency.
--   * plan_service_inclusions: how many free uses of a service a package includes.
--   * subscription_service_balances: those uses, copied onto a subscription when it is sold. Existing subscriptions get
--     no rows (no backfill), so nothing changes for them.
--   * service_uses: one recorded use; append-only by trigger, except the one-time reversal.
--   * service_settings: one row; services are off until the owner turns them on, and the service form layout.
--   * permission_catalog: service.read, service.redeem, service.reverse (BRANCH), service.manage (MIXED),
--     service.settings.manage (ORG). No role_permission_settings rows: access is the code defaults until the owner
--     changes a switch in Roles.
-- No existing row changes.
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('service.read', 'service.manage', 'service.redeem',
--      'service.reverse', 'service.settings.manage');
--   2. DELETE FROM "permission_catalog" WHERE "code" IN (the same five codes);
--   3. DROP TRIGGER "service_uses_append_only" ON "service_uses"; DROP FUNCTION "service_uses_append_only"();
--   4. DROP TABLE "service_uses", "subscription_service_balances", "plan_service_inclusions", "service_branch_prices",
--      "services", "service_categories", "service_settings";   (loses services, balances and uses)
--   5. DROP TYPE "ServiceKind";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes before
-- the code rollback is deployed. Steps 3 to 5 can run after it.

-- CreateEnum
CREATE TYPE "ServiceKind" AS ENUM ('SESSION', 'FREEZE_DAYS');

-- CreateTable
CREATE TABLE "service_categories" (
    "id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "color" VARCHAR(7) NOT NULL DEFAULT '#0f766e',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "service_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "services" (
    "id" UUID NOT NULL,
    "branch_id" UUID,
    "category_id" UUID,
    "name" VARCHAR(80) NOT NULL,
    "kind" "ServiceKind" NOT NULL DEFAULT 'SESSION',
    "description" VARCHAR(1000),
    "slot_interval_minutes" SMALLINT NOT NULL DEFAULT 60,
    "session_minutes" SMALLINT,
    "buffer_minutes" SMALLINT NOT NULL DEFAULT 0,
    "capacity" SMALLINT NOT NULL DEFAULT 1,
    "freeze_days" SMALLINT,
    "price" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'SDG',
    "image" TEXT,
    "eligible_gender" "Gender",
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "bookable" BOOLEAN NOT NULL DEFAULT true,
    "show_in_quick_actions" BOOLEAN NOT NULL DEFAULT false,
    "show_in_app" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_branch_prices" (
    "service_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "service_branch_prices_pkey" PRIMARY KEY ("service_id","branch_id")
);

-- CreateTable
CREATE TABLE "plan_service_inclusions" (
    "plan_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "quantity" SMALLINT NOT NULL,

    CONSTRAINT "plan_service_inclusions_pkey" PRIMARY KEY ("plan_id","service_id")
);

-- CreateTable
CREATE TABLE "subscription_service_balances" (
    "subscription_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "total" SMALLINT NOT NULL,
    "used" SMALLINT NOT NULL DEFAULT 0,

    CONSTRAINT "subscription_service_balances_pkey" PRIMARY KEY ("subscription_id","service_id")
);

-- CreateTable
CREATE TABLE "service_uses" (
    "id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "used_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recorded_by_id" UUID NOT NULL,
    "note" VARCHAR(300),
    "reversed_at" TIMESTAMPTZ(6),
    "reversed_by_id" UUID,
    "reversal_reason" VARCHAR(300),

    CONSTRAINT "service_uses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_settings" (
    "id" SMALLINT NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "form_layout" JSONB NOT NULL DEFAULT '{}',
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "service_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "services_branch_id_idx" ON "services"("branch_id");

-- CreateIndex
CREATE INDEX "services_category_id_idx" ON "services"("category_id");

-- CreateIndex
CREATE INDEX "service_branch_prices_branch_id_idx" ON "service_branch_prices"("branch_id");

-- CreateIndex
CREATE INDEX "plan_service_inclusions_service_id_idx" ON "plan_service_inclusions"("service_id");

-- CreateIndex
CREATE INDEX "subscription_service_balances_service_id_idx" ON "subscription_service_balances"("service_id");

-- CreateIndex
CREATE INDEX "service_uses_subscription_id_used_at_idx" ON "service_uses"("subscription_id", "used_at");

-- CreateIndex
CREATE INDEX "service_uses_branch_id_used_at_idx" ON "service_uses"("branch_id", "used_at");

-- CreateIndex
CREATE INDEX "service_uses_service_id_idx" ON "service_uses"("service_id");

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "service_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_branch_prices" ADD CONSTRAINT "service_branch_prices_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_branch_prices" ADD CONSTRAINT "service_branch_prices_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_service_inclusions" ADD CONSTRAINT "plan_service_inclusions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_service_inclusions" ADD CONSTRAINT "plan_service_inclusions_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_service_balances" ADD CONSTRAINT "subscription_service_balances_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_service_balances" ADD CONSTRAINT "subscription_service_balances_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_uses" ADD CONSTRAINT "service_uses_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_uses" ADD CONSTRAINT "service_uses_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_uses" ADD CONSTRAINT "service_uses_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Names: unique case-insensitively, per scope for services (two organization-wide services cannot share a name).
CREATE UNIQUE INDEX "service_categories_name_key" ON "service_categories" (lower("name"));
CREATE UNIQUE INDEX "services_branch_id_name_key" ON "services" ("branch_id", lower("name")) NULLS NOT DISTINCT;

ALTER TABLE "service_categories" ADD CONSTRAINT "service_categories_color" CHECK ("color" ~ '^#[0-9a-fA-F]{6}$');
ALTER TABLE "service_categories" ADD CONSTRAINT "service_categories_name" CHECK (length(btrim("name")) > 0);

ALTER TABLE "services" ADD CONSTRAINT "services_ranges" CHECK (
  length(btrim("name")) > 0
  AND "slot_interval_minutes" BETWEEN 5 AND 720
  AND ("session_minutes" IS NULL OR "session_minutes" BETWEEN 5 AND 720)
  AND "buffer_minutes" BETWEEN 0 AND 240
  AND "capacity" BETWEEN 1 AND 100
  AND "price" >= 0
);
-- Extra freeze days: only on a FREEZE_DAYS service, and it must have them.
ALTER TABLE "services" ADD CONSTRAINT "services_freeze_days" CHECK (
  ("kind" = 'FREEZE_DAYS' AND "freeze_days" BETWEEN 1 AND 365) OR ("kind" <> 'FREEZE_DAYS' AND "freeze_days" IS NULL)
);
-- A picture is a data: URL of an image, at most about 1 MB.
ALTER TABLE "services" ADD CONSTRAINT "services_image" CHECK (
  "image" IS NULL OR ("image" LIKE 'data:image/%' AND length("image") <= 1400000)
);

ALTER TABLE "service_branch_prices" ADD CONSTRAINT "service_branch_prices_price" CHECK ("price" >= 0);
ALTER TABLE "plan_service_inclusions" ADD CONSTRAINT "plan_service_inclusions_quantity" CHECK ("quantity" BETWEEN 1 AND 999);
ALTER TABLE "subscription_service_balances" ADD CONSTRAINT "subscription_service_balances_used" CHECK (
  "total" BETWEEN 1 AND 999 AND "used" >= 0 AND "used" <= "total"
);
ALTER TABLE "service_uses" ADD CONSTRAINT "service_uses_reversal" CHECK (
  ("reversed_at" IS NULL AND "reversed_by_id" IS NULL AND "reversal_reason" IS NULL)
  OR ("reversed_at" IS NOT NULL AND "reversed_by_id" IS NOT NULL AND length(btrim("reversal_reason")) > 0)
);
ALTER TABLE "service_settings" ADD CONSTRAINT "service_settings_single_row" CHECK ("id" = 1);

-- A use is never deleted, and only its one-time reversal may change it (the reversal columns, from empty).
CREATE FUNCTION "service_uses_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'service_uses rows cannot be deleted';
  END IF;
  IF OLD."reversed_at" IS NOT NULL
     OR NEW."id" <> OLD."id" OR NEW."subscription_id" <> OLD."subscription_id" OR NEW."service_id" <> OLD."service_id"
     OR NEW."branch_id" <> OLD."branch_id" OR NEW."used_at" <> OLD."used_at" OR NEW."recorded_by_id" <> OLD."recorded_by_id"
     OR NEW."note" IS DISTINCT FROM OLD."note" THEN
    RAISE EXCEPTION 'service_uses rows are append-only; only a one-time reversal may change them';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "service_uses_append_only"
  BEFORE UPDATE OR DELETE ON "service_uses"
  FOR EACH ROW EXECUTE FUNCTION "service_uses_append_only"();

INSERT INTO "service_settings" ("id", "enabled", "form_layout", "updated_at") VALUES (1, false, '{}', CURRENT_TIMESTAMP);

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('service.read', 'BRANCH', false),
  ('service.manage', 'MIXED', false),
  ('service.redeem', 'BRANCH', false),
  ('service.reverse', 'BRANCH', false),
  ('service.settings.manage', 'ORG', false);
