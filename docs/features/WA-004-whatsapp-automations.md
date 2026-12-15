# WA-004 — WhatsApp automatic messages (phase 4)

Owner approval: 2026-12-15 («راجع طلبات عامل التوصيل», then «داخل خدمة الويب الحالية»): bring the EVT-002
outbox worker chain onto main and run it inside the existing web service, for WhatsApp event types only.

## What it does

- Two automatic messages, each off until staff with `whatsapp.settings.manage` turn it on:
  - `MEMBER_CREATED` on `member.created`: a template of category `WELCOME`.
  - `SUBSCRIPTION_SOLD` on `membership.subscription.sold` (new subscription or renewal): a template of
    category `PAYMENT_CONFIRMATION`.
- Turning one on needs a live template of the right category. The time it was turned on is kept
  (`enabled_at`); events that happened before it are acknowledged and never sent.
- Each message waits `delay_minutes` (default 10, 0 to 1440) after the event. That gives staff time to record
  the member's service consent at the desk.
- The message goes into the WA-003 send queue as `source = AUTOMATION`, `consent_kind = SERVICE`, with the
  template's placeholders filled: `name`, `client_name`, `phone`, `barcode` (member number), `gym_name`,
  `branch_name`, `date`, `time`, and for subscriptions `package`, `start_date`, `end_date`, `days`.
- The send queue checks consent just before sending. A number with no recorded service consent is cancelled
  as `NO_CONSENT`; a withdrawn one as `CONSENT_WITHDRAWN`. Quiet hours, gaps and the daily limit apply as in
  WA-003.
- One message per event at most: `whatsapp_messages.outbox_event_id` is unique.

## How events reach it

- The EVT-002 chain (PRs 153, 155 to 160, 162) is merged here: per-aggregate ordered claims with
  `SKIP LOCKED`, the handler registry, the dispatcher and worker heartbeats (`worker_heartbeats`,
  `GET /outbox/workers` for the owner).
- Inside the web service, every 10 seconds, the automations service claims only the event types of the
  automations that are on (up to 10 per pass) and records a heartbeat. With both off it claims nothing.
- The separate `start:outbox-worker` process stays unused (`OUTBOX_WORKER_ENABLED` is not set).

## Screens

- Marketing → Automatic messages: per automation, the template, the delay, on or off.
- Marketing → WhatsApp messages shows automatic messages with the others.

## Not in this phase

- Renewal reminders before expiry, attendance and training messages, the daily summary (they need
  scheduled jobs rather than events).
- Chat history import and silent leads (wait for the owner's privacy decision).
- How long message text is kept (the owner's decision).

## Data

`whatsapp_automations` holds settings only. Audit entries `WHATSAPP_AUTOMATION_UPDATED` record the trigger,
on or off, the template id and the delay. Messages hold the member's phone number and the filled text, as
in WA-003.

Rollback steps are in the headers of `prisma/migrations/20261215190100_wa_004_message_source_automation` and
`prisma/migrations/20261215190200_wa_004_automations`.
