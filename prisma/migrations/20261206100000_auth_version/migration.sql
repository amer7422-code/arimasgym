-- Invalidate already-issued staff access tokens after credential, role or status changes.
ALTER TABLE "users"
  ADD COLUMN "auth_version" INTEGER NOT NULL DEFAULT 0;
