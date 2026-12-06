-- Invalidate already-issued staff access tokens after credential, role or status changes.
ALTER TABLE "users"
  ADD COLUMN "auth_version" INTEGER NOT NULL DEFAULT 0;

-- Existing refresh sessions predate the authVersion claim and must not mint new-version access tokens.
UPDATE "refresh_tokens"
SET "revoked_at" = CURRENT_TIMESTAMP
WHERE "revoked_at" IS NULL;
