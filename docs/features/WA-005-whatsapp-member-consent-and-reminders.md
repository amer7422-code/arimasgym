# WA-005 — Member consent by registration, renewal and expiry reminders, more automatic messages

Owner request: 2026-12-15 20:53 (Cairo): remove the WhatsApp consent screen and make consent automatic when a
member registers at the club; send automatic messages at subscription, on renewal payment, when a subscription
ends, and some days before it ends (3 or 5, set in WhatsApp settings); add further features.

## Consent

- A member's own phone number counts as consenting to both service and marketing messages, with nothing
  recorded (`WhatsappConsentService.hasConsent`). No rows are written for members and no data migration runs.
- A stop keyword sent by the contact still writes REVOKED rows, and a row always wins over the member rule, so a
  member who sends a stop word gets nothing more.
- Numbers that are not a member's (leads, others) still need a GRANTED row; with the screen gone they receive
  nothing unless one is recorded through the API.
- The Marketing → WhatsApp consent screen is removed. The `/whatsapp/consents` API and the
  `whatsapp.consent.manage` permission stay, for stop-word records and lookups.

## Automatic messages

Event automations (WA-004), unchanged:

| Trigger | When | Template category |
|---|---|---|
| `MEMBER_CREATED` | a member is registered | WELCOME |
| `SUBSCRIPTION_SOLD` | a subscription is sold or a renewal is paid | PAYMENT_CONFIRMATION |

Scheduled automations (new), prepared once a day from `automation_hour` (local time in `timezone`):

| Trigger | When | Category | Consent kind |
|---|---|---|---|
| `SUBSCRIPTION_EXPIRING` | `expiry_reminder_days` before a subscription ends (default 3) | RENEWAL_REMINDER | SERVICE |
| `SUBSCRIPTION_EXPIRED` | the day after it ended | RENEWAL_REMINDER | SERVICE |
| `MEMBER_WIN_BACK` | `win_back_days` after it ended (default 7) | INVITATION | MARKETING |
| `MEMBER_INACTIVE` | the last allowed visit was `inactive_days` ago (default 14) and a subscription runs today | ATTENDANCE | SERVICE |
| `MEMBER_BIRTHDAY` | the member's birthday, when recorded | GENERAL | SERVICE |

- Only active or frozen subscriptions of active members count, and a member who already holds a later,
  not-cancelled subscription is left out (they renewed). One message per member and occasion.
- Each scheduled message has an `automation_key` (unique), e.g. `SUBSCRIPTION_EXPIRING:<subscription>:<end date>`,
  so the pass can run every ten minutes and queues each message once. A day the server is down is not caught up.
- For `SUBSCRIPTION_EXPIRING` and `MEMBER_INACTIVE`, `{days}` is the number of days set in WhatsApp settings.
- Up to 500 targets per automation per pass.
- Every automation starts off. Messages go through the WA-003 send queue: quiet hours, gaps, daily limit and the
  consent check when due.

## Screens

- Marketing → Automatic messages: all seven, with when each sends, messages sent in the last 30 days and
  messages waiting now. Event automations keep their delay; scheduled ones use the hour in settings.
- Marketing → WhatsApp settings: "Automatic message timing" with the three day counts and the hour.

## Data

No personal data is added. `whatsapp_settings` gains four timing columns with a CHECK; `whatsapp_messages`
gains `automation_key`. Rollback steps are in the headers of
`prisma/migrations/20261215200000_wa_005_automation_triggers` and
`prisma/migrations/20261215200100_wa_005_scheduled_automations`.
