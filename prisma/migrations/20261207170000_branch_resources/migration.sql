-- F-54 rooms, zones and resources per branch. Expand-only: one enum and one table.

-- CreateEnum
CREATE TYPE "ResourceType" AS ENUM ('STUDIO', 'COURT', 'POOL', 'ROOM', 'ZONE', 'EQUIPMENT');

-- CreateTable
CREATE TABLE "branch_resources" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "name_key" TEXT NOT NULL,
    "type" "ResourceType" NOT NULL,
    "capacity" INTEGER,
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "branch_resources_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "branch_resources_branch_id_name_key_key" ON "branch_resources"("branch_id", "name_key");

-- AddForeignKey
ALTER TABLE "branch_resources" ADD CONSTRAINT "branch_resources_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "branch_resources" ADD CONSTRAINT "branch_resources_valid" CHECK (
  char_length(btrim("name")) BETWEEN 2 AND 80
  AND "name_key" = lower(btrim("name"))
  AND ("capacity" IS NULL OR "capacity" BETWEEN 1 AND 500)
  AND ("type" = 'EQUIPMENT' OR "capacity" IS NOT NULL)
  AND ("notes" IS NULL OR char_length("notes") <= 500));
