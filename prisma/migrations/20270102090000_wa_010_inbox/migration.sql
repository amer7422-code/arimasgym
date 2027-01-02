-- WA-010: the WhatsApp inbox (owner picked it on 2027-01-02, "صندوق رسائل واتساب", built in code only; it is not pushed before
-- they approve). What a member or a lead writes to one of the club's numbers can be read and answered inside the app.
--   * whatsapp_settings: inbox_enabled (off: nothing that arrives is stored, as before), inbox_retention_days (older messages
--     are deleted) and inbox_reply_minutes (after how long without an answer the bell rings).
--   * whatsapp_conversations: one per club number and contact.
--   * whatsapp_inbox_messages: what the contact wrote, and what was answered from the phone itself. Of a picture, a voice
--     note or a file only its kind and its caption are kept, never the file.
--   * whatsapp_messages.conversation_id: an answer written in the app. It goes through the same send queue as every message.
--   * permission_catalog: whatsapp.inbox.read, whatsapp.inbox.reply and notify.inbox (BRANCH).
-- No existing row changes its meaning, and the inbox starts switched off.
--
-- Rollback (loses the conversations; nothing else reads them):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('whatsapp.inbox.read', 'whatsapp.inbox.reply',
--      'notify.inbox'); then the same codes FROM "permission_catalog" ("code").
--   2. UPDATE "whatsapp_messages" SET "source" = 'MANUAL' WHERE "source" = 'REPLY';
--      ALTER TABLE "whatsapp_messages" DROP COLUMN "conversation_id"; DROP INDEX "whatsapp_messages_account_id_to_phone_idx".
--   3. DROP TABLE "whatsapp_inbox_messages", "whatsapp_conversations"; drop the three inbox_ columns of whatsapp_settings.
--   4. DELETE FROM "staff_notification_preferences" WHERE "kind" = 'inbox', then its kind check without 'inbox'.
-- The enum value REPLY can stay. The previous release refuses to start while permission_catalog holds codes it does not
-- know, so step 1 comes before the code rollback is deployed.

-- AlterEnum
ALTER TYPE "WhatsappMessageSource" ADD VALUE 'REPLY';

-- AlterTable
ALTER TABLE "whatsapp_settings"
  ADD COLUMN "inbox_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "inbox_retention_days" INTEGER NOT NULL DEFAULT 90,
  ADD COLUMN "inbox_reply_minutes" INTEGER NOT NULL DEFAULT 60,
  ADD CONSTRAINT "whatsapp_settings_inbox_chk" CHECK ("inbox_retention_days" BETWEEN 7 AND 365 AND "inbox_reply_minutes" BETWEEN 5 AND 1440);

-- CreateTable
CREATE TABLE "whatsapp_conversations" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "phone" VARCHAR(16) NOT NULL,
    "contact_name" VARCHAR(80),
    "branch_id" UUID,
    "status" VARCHAR(6) NOT NULL DEFAULT 'OPEN',
    "assigned_to_id" UUID,
    "last_inbound_at" TIMESTAMPTZ(6),
    "answered_at" TIMESTAMPTZ(6),
    "waiting_since" TIMESTAMPTZ(6),
    "last_message_at" TIMESTAMPTZ(6) NOT NULL,
    "last_kind" VARCHAR(8) NOT NULL,
    "last_text" VARCHAR(200),
    "last_from_us" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "whatsapp_conversations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "whatsapp_conversations_status_chk" CHECK ("status" IN ('OPEN', 'CLOSED')),
    -- Whoever is waiting for an answer has written, and their conversation is open.
    CONSTRAINT "whatsapp_conversations_waiting_chk" CHECK ("waiting_since" IS NULL OR ("status" = 'OPEN' AND "last_inbound_at" IS NOT NULL))
);

-- CreateTable
CREATE TABLE "whatsapp_inbox_messages" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "from_us" BOOLEAN NOT NULL,
    "kind" VARCHAR(8) NOT NULL,
    "body" VARCHAR(4096),
    "provider_message_id" VARCHAR(128) NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "whatsapp_inbox_messages_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "whatsapp_inbox_messages_kind_chk" CHECK ("kind" IN ('TEXT', 'IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT', 'STICKER', 'LOCATION', 'CONTACT', 'OTHER')),
    CONSTRAINT "whatsapp_inbox_messages_text_chk" CHECK ("kind" <> 'TEXT' OR "body" IS NOT NULL)
);

-- AlterTable
ALTER TABLE "whatsapp_messages" ADD COLUMN "conversation_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_conversations_account_id_phone_key" ON "whatsapp_conversations"("account_id", "phone");
CREATE INDEX "whatsapp_conversations_branch_id_status_last_message_at_idx" ON "whatsapp_conversations"("branch_id", "status", "last_message_at");
CREATE INDEX "whatsapp_conversations_branch_id_waiting_since_idx" ON "whatsapp_conversations"("branch_id", "waiting_since");
CREATE INDEX "whatsapp_conversations_assigned_to_id_idx" ON "whatsapp_conversations"("assigned_to_id");
CREATE INDEX "whatsapp_conversations_last_message_at_idx" ON "whatsapp_conversations"("last_message_at");
-- WhatsApp can hand over the same message twice.
CREATE UNIQUE INDEX "whatsapp_inbox_messages_conversation_id_provider_message_id_key" ON "whatsapp_inbox_messages"("conversation_id", "provider_message_id");
CREATE INDEX "whatsapp_inbox_messages_conversation_id_at_idx" ON "whatsapp_inbox_messages"("conversation_id", "at");
CREATE INDEX "whatsapp_inbox_messages_at_idx" ON "whatsapp_inbox_messages"("at");
CREATE INDEX "whatsapp_messages_conversation_id_idx" ON "whatsapp_messages"("conversation_id");
CREATE INDEX "whatsapp_messages_account_id_to_phone_idx" ON "whatsapp_messages"("account_id", "to_phone");

-- AddForeignKey
ALTER TABLE "whatsapp_conversations" ADD CONSTRAINT "whatsapp_conversations_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "whatsapp_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "whatsapp_conversations" ADD CONSTRAINT "whatsapp_conversations_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "whatsapp_conversations" ADD CONSTRAINT "whatsapp_conversations_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "whatsapp_inbox_messages" ADD CONSTRAINT "whatsapp_inbox_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "whatsapp_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "whatsapp_conversations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('whatsapp.inbox.read', 'BRANCH', false),
  ('whatsapp.inbox.reply', 'BRANCH', false),
  ('notify.inbox', 'BRANCH', false);

-- The bell
ALTER TABLE "staff_notification_preferences" DROP CONSTRAINT "staff_notification_preferences_kind_chk";
ALTER TABLE "staff_notification_preferences" ADD CONSTRAINT "staff_notification_preferences_kind_chk"
  CHECK ("kind" IN ('subscriptions', 'leads', 'cash', 'whatsapp', 'attendance', 'leaves', 'followups', 'stock', 'payroll', 'contracts', 'bookings', 'expenses', 'people', 'feedback', 'tasks', 'shifts', 'targets', 'reviews', 'accounting', 'advances', 'overtime', 'inbox'));
