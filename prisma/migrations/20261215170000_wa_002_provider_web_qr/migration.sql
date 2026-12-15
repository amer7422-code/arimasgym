-- WA-002 phase 2, step 1 of 2: adds the WEB_QR provider value (a number linked by QR scan or pairing code).
-- Kept in its own migration because PostgreSQL does not let a new enum value be used in the transaction that adds it,
-- and step 2 uses it as a column default.
-- Rollback: PostgreSQL cannot drop an enum value in place. Leave it; nothing uses it once step 2 is rolled back.

ALTER TYPE "WhatsappProvider" ADD VALUE 'WEB_QR';
