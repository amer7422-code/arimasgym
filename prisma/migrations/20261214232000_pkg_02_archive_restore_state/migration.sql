-- PKG-02 correction: preserve a package's active state across reversible archive/restore.
-- Legacy archived rows cannot reveal their pre-archive state; backfill TRUE to retain the
-- previously implemented restore behavior for those rows. New archives record the exact state.
ALTER TABLE "plans" ADD COLUMN "archived_was_active" BOOLEAN;

UPDATE "plans"
SET "archived_was_active" = TRUE
WHERE "archived_at" IS NOT NULL;

ALTER TABLE "plans"
  ADD CONSTRAINT "plans_archived_was_active_chk"
  CHECK (("archived_at" IS NULL) = ("archived_was_active" IS NULL));
