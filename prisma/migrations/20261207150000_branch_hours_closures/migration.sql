-- F-52 branch opening hours and closures. Expand-only: one enum value and two new tables.
-- Branches without rows keep today's behaviour (always open).

-- AlterEnum
ALTER TYPE "AccessReason" ADD VALUE 'BRANCH_CLOSED';

-- CreateTable
CREATE TABLE "branch_opening_hours" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "weekday" SMALLINT NOT NULL,
    "open_minute" SMALLINT NOT NULL,
    "close_minute" SMALLINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "branch_opening_hours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "branch_closures" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "branch_closures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "branch_opening_hours_branch_id_weekday_open_minute_key" ON "branch_opening_hours"("branch_id", "weekday", "open_minute");

-- CreateIndex
CREATE INDEX "branch_closures_branch_id_ends_on_idx" ON "branch_closures"("branch_id", "ends_on");

-- AddForeignKey
ALTER TABLE "branch_opening_hours" ADD CONSTRAINT "branch_opening_hours_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_closures" ADD CONSTRAINT "branch_closures_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Guard the data even if a write bypasses the API.
ALTER TABLE "branch_opening_hours" ADD CONSTRAINT "branch_opening_hours_valid" CHECK (
  "weekday" BETWEEN 0 AND 6 AND "open_minute" BETWEEN 0 AND 1439 AND "close_minute" BETWEEN 1 AND 1440 AND "close_minute" > "open_minute");
ALTER TABLE "branch_closures" ADD CONSTRAINT "branch_closures_valid" CHECK ("ends_on" >= "starts_on" AND length(btrim("reason")) > 0);
