-- Tokens issued before the session-version claim must not remain usable.
-- Access tokens without sv are rejected by AuthGuard; revoke old refresh rows
-- so they cannot be rotated into a new token carrying the current session version.
UPDATE "refresh_tokens"
SET "revoked_at" = CURRENT_TIMESTAMP
WHERE "revoked_at" IS NULL;
