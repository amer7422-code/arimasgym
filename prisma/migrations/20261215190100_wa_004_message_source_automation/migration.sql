-- WA-004 phase 4, step 1 of 2: a new source for automatic messages. On its own because a new enum value cannot
-- be used in the transaction that adds it.
-- Rollback: PostgreSQL cannot drop an enum value; leave it (unused) or recreate the type after step 2's rollback.

ALTER TYPE "WhatsappMessageSource" ADD VALUE 'AUTOMATION';
