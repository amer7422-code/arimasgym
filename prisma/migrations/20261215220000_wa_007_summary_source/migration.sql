-- WA-007 step 1 of 2: a message source for the club's daily summary. A new enum value cannot be used in the
-- transaction that adds it, so it comes in its own migration.
-- Additive only. Rollback: PostgreSQL cannot drop an enum value; leave it in place (nothing uses it once the
-- WA-007 code is gone), or recreate the type without it after deleting rows that use it.

ALTER TYPE "WhatsappMessageSource" ADD VALUE 'SUMMARY';
