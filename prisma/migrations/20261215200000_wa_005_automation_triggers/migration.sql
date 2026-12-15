-- WA-005 step 1 of 2: new automatic message occasions. A new enum value cannot be used in the transaction
-- that adds it, so the values come in their own migration.
-- Additive only. Rollback: PostgreSQL cannot drop an enum value; leave the values in place (nothing uses them
-- once the WA-005 code is gone), or recreate the type without them after deleting rows that use them.

ALTER TYPE "WhatsappAutomationTrigger" ADD VALUE 'SUBSCRIPTION_EXPIRING';
ALTER TYPE "WhatsappAutomationTrigger" ADD VALUE 'SUBSCRIPTION_EXPIRED';
ALTER TYPE "WhatsappAutomationTrigger" ADD VALUE 'MEMBER_WIN_BACK';
ALTER TYPE "WhatsappAutomationTrigger" ADD VALUE 'MEMBER_INACTIVE';
ALTER TYPE "WhatsappAutomationTrigger" ADD VALUE 'MEMBER_BIRTHDAY';
