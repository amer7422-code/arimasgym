# WA-003 — WhatsApp send queue (phase 3)

Owner approval: 2026-12-15 («ابدأ المرحلة 3»), after phases 1 and 2 (PR 193, 194) were merged.

## What it does

- Every outgoing WhatsApp message is a row in `whatsapp_messages` with its status:
  `QUEUED`, `HELD`, `SENDING`, `SENT`, `FAILED`, `CANCELLED`, and a reason where it applies.
- Staff with `whatsapp.message.manage` (owner by default) queue a message to one number. The number must
  have given the consent the message relies on: `SERVICE` for confirmations and reminders, `MARKETING` for
  offers. A template can be the starting point; the text is what is sent.
- Messages leave from the automatic-send number only (`whatsapp_accounts.is_auto_send`, at most one).
- A worker in the server instance that holds that number's connection sends one message at a time:
  - a random wait between `min_gap_seconds` and `max_gap_seconds` after each message;
  - no more than the number's `daily_limit` since local midnight in `whatsapp_settings.timezone`;
  - nothing between `quiet_start_hour` and `quiet_end_hour` (local time; equal hours mean none).
- Consent is checked again just before sending. A withdrawn consent cancels the message
  (`CONSENT_WITHDRAWN`).
- With no automatic-send number, or while it is not connected, messages are `HELD`. Staff release held and
  failed messages in one action once the number is back, or cancel them.
- A failed send waits 1 minute, then 5 minutes; the third failure is final (`SEND_FAILED`).
- A send that was cut off (the claim ran out, e.g. the server restarted mid-send) is marked
  `FAILED`/`INTERRUPTED` and never sent again, because it may have arrived.
- Test messages from the numbers screen are logged in the same table (`source = TEST`) and count against
  the daily limit.

## Screens

- Marketing → WhatsApp messages: compose, filter by status, release held, cancel.
- Marketing → WhatsApp numbers: today's use per number, capacity of the connected numbers, held count.
- Marketing → WhatsApp settings: time zone, quiet hours, shortest and longest gap.

## Not in this phase

- Automatic messages from events (phase 4, needs the outbox delivery worker).
- Delivery and read receipts; a second number as a fallback; a gradual warm-up of the daily limit.
- Importing chat history and creating leads from it (waits for the owner's privacy decision).
- How long message text is kept: no automatic deletion yet. This is the owner's decision.

## Data

`whatsapp_messages` holds the phone number and the text of each message (personal data). Audit entries
(`WHATSAPP_MESSAGE_QUEUED`, `WHATSAPP_MESSAGES_RELEASED`, `WHATSAPP_MESSAGE_CANCELLED`) record ids, kinds and
counts, never the phone number or text.

Rollback steps are in the header of `prisma/migrations/20261215180000_wa_003_send_queue/migration.sql`.
