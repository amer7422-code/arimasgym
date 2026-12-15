-- WA-004 phase 4, step 2 of 2: automatic WhatsApp messages on events.
-- Additive only: one table, one enum, two nullable columns on whatsapp_messages. No personal data is added:
-- whatsapp_automations holds settings; whatsapp_messages already holds the phone and text of each message.
-- Nothing is turned on: every automation starts disabled.
--
-- Rollback (no other table depends on these):
--   1. DROP TABLE "whatsapp_automations";
--   2. DROP INDEX "whatsapp_messages_outbox_event_id_key";
--      ALTER TABLE "whatsapp_messages" DROP COLUMN "outbox_event_id", DROP COLUMN "automation_trigger";
--   3. DROP TYPE "WhatsappAutomationTrigger";

CREATE TYPE "WhatsappAutomationTrigger" AS ENUM ('MEMBER_CREATED', 'SUBSCRIPTION_SOLD');

ALTER TABLE "whatsapp_messages" ADD COLUMN "automation_trigger" "WhatsappAutomationTrigger",
ADD COLUMN "outbox_event_id" UUID;

-- A redelivered outbox event finds its message already queued and adds nothing.
CREATE UNIQUE INDEX "whatsapp_messages_outbox_event_id_key" ON "whatsapp_messages"("outbox_event_id");

CREATE TABLE "whatsapp_automations" (
    "trigger" "WhatsappAutomationTrigger" NOT NULL,
    "template_id" UUID,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "enabled_at" TIMESTAMPTZ(6),
    "delay_minutes" INTEGER NOT NULL DEFAULT 10,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "whatsapp_automations_pkey" PRIMARY KEY ("trigger"),
    CONSTRAINT "whatsapp_automations_delay_range" CHECK ("delay_minutes" BETWEEN 0 AND 1440),
    CONSTRAINT "whatsapp_automations_enabled_needs_template" CHECK (NOT "enabled" OR ("template_id" IS NOT NULL AND "enabled_at" IS NOT NULL))
);

ALTER TABLE "whatsapp_automations" ADD CONSTRAINT "whatsapp_automations_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "whatsapp_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;
