-- PKG-02 phase 2a: package types, archive/display metadata, and future-sale/access snapshots.
-- Additive only. Existing plans/subscriptions retain today's behavior through neutral defaults.

CREATE TYPE "FreezeMinimumExtension" AS ENUM ('ACTUAL_DAYS', 'MINIMUM');

ALTER TYPE "AccessReason" ADD VALUE 'OUTSIDE_ALLOWED_TIME';

CREATE TABLE "plan_types" (
    "id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "plan_types_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "plan_types_name_key" ON "plan_types" ("name");
CREATE UNIQUE INDEX "plan_types_name_lower_key" ON "plan_types" (LOWER("name"));
CREATE INDEX "plan_types_is_active_sort_order_idx" ON "plan_types" ("is_active", "sort_order", "name");

ALTER TABLE "plans"
  ADD COLUMN "type_id" UUID,
  ADD COLUMN "archived_at" TIMESTAMPTZ(6),
  ADD COLUMN "archived_by_id" UUID,
  ADD COLUMN "show_in_app" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "sale_starts_on" DATE,
  ADD COLUMN "sale_ends_on" DATE,
  ADD COLUMN "max_sales" INTEGER,
  ADD COLUMN "eligible_gender" "Gender",
  ADD COLUMN "min_age" SMALLINT,
  ADD COLUMN "max_age" SMALLINT,
  ADD COLUMN "first_subscription_only" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "access_windows" JSONB,
  ADD COLUMN "min_freeze_days" SMALLINT,
  ADD COLUMN "freeze_minimum_extends" "FreezeMinimumExtension" NOT NULL DEFAULT 'ACTUAL_DAYS',
  ADD COLUMN "guest_passes" SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN "highlights" VARCHAR(80)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(80)[];

ALTER TABLE "plans"
  ADD CONSTRAINT "plans_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "plan_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "plans_sale_window_chk" CHECK ("sale_ends_on" IS NULL OR "sale_starts_on" IS NULL OR "sale_ends_on" >= "sale_starts_on"),
  ADD CONSTRAINT "plans_max_sales_chk" CHECK ("max_sales" IS NULL OR "max_sales" > 0),
  ADD CONSTRAINT "plans_age_range_chk" CHECK (
    ("min_age" IS NULL OR "min_age" BETWEEN 0 AND 120)
    AND ("max_age" IS NULL OR "max_age" BETWEEN 0 AND 120)
    AND ("min_age" IS NULL OR "max_age" IS NULL OR "min_age" <= "max_age")
  ),
  ADD CONSTRAINT "plans_min_freeze_days_chk" CHECK (
    "min_freeze_days" IS NULL OR ("min_freeze_days" >= 1 AND "min_freeze_days" <= "max_freeze_days")
  ),
  ADD CONSTRAINT "plans_guest_passes_chk" CHECK ("guest_passes" BETWEEN 0 AND 100),
  ADD CONSTRAINT "plans_highlights_count_chk" CHECK (CARDINALITY("highlights") <= 10),
  ADD CONSTRAINT "plans_archive_fields_chk" CHECK (
    ("archived_at" IS NULL) = ("archived_by_id" IS NULL)
    AND ("archived_at" IS NULL OR "is_active" = FALSE)
  );

ALTER TABLE "subscriptions"
  ADD COLUMN "access_windows" JSONB,
  ADD COLUMN "min_freeze_days" SMALLINT,
  ADD COLUMN "freeze_minimum_extends" "FreezeMinimumExtension" NOT NULL DEFAULT 'ACTUAL_DAYS',
  ADD COLUMN "guest_passes_total" SMALLINT NOT NULL DEFAULT 0,
  ADD CONSTRAINT "subscriptions_min_freeze_days_chk" CHECK (
    "min_freeze_days" IS NULL OR ("min_freeze_days" >= 1 AND "min_freeze_days" <= "max_freeze_days")
  ),
  ADD CONSTRAINT "subscriptions_guest_passes_total_chk" CHECK ("guest_passes_total" BETWEEN 0 AND 100);

CREATE INDEX "plans_type_id_idx" ON "plans" ("type_id");
CREATE INDEX "subscriptions_plan_id_idx" ON "subscriptions" ("plan_id");
