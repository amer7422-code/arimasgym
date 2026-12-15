# WA-007 — WhatsApp daily club summary

## What it does

Once a day, from a chosen local hour, each staff member the owner picks gets one WhatsApp message with the day
before at the club, per branch:

- new members (home branch, registered that day);
- new subscriptions (sold at the branch that day);
- entries allowed, and refused when there were any;
- money collected in the branch currency, net of refunds, split by payment method (cash, card, bank transfer, wallet);
- subscriptions ending within the expiry reminder days (the WA-005 setting), and those whose last day was that day.

A person sees only the branches they are assigned to. An organization-wide assignment (no branch) sees every
active branch. Kiosk accounts are never offered.

## Settings

`GET /whatsapp/daily-summary` and `PUT /whatsapp/daily-summary`, permission `whatsapp.settings.manage`
(organization scope), shown as a card on the WhatsApp settings page with its own save button.

| Field | Default | Rule |
| --- | --- | --- |
| `enabled` | `false` | Nothing is sent while off. |
| `hour` | `9` | 0 to 23, local time in the WhatsApp settings time zone. |
| `userIds` | `[]` | At most 20; each must be active staff (not kiosk), else 422 `RECIPIENT_NOT_STAFF`. |

The GET also returns the list of staff who can receive it (name, roles, branches, last four digits of the phone),
a preview of yesterday across every active branch, and counts of summaries sent in 30 days and waiting now.
Every change is audited as `WHATSAPP_DAILY_SUMMARY_UPDATED` with who was added and removed.

## Sending

- The pass rides the automations worker tick and runs at most every ten minutes.
- From the hour onward it queues one message per chosen person with the key `DAILY_SUMMARY:<userId>:<day>`, so a
  person gets one summary a day however many passes run. `notBefore` is the summary hour.
- Messages go through the normal send queue (auto-send number, quiet hours, gaps, daily limit) with source
  `SUMMARY` and consent kind `SERVICE`.
- A staff number needs no recorded consent. A recorded refusal for that number (for example after a stop word)
  still cancels it as `CONSENT_WITHDRAWN`.

## Data

- Migration `20261215220000_wa_007_summary_source`: adds `SUMMARY` to `WhatsappMessageSource`.
- Migration `20261215220100_wa_007_daily_summary`: adds `daily_summary_enabled`, `daily_summary_hour` and
  `daily_summary_user_ids` to `whatsapp_settings`, with a CHECK on the hour (0 to 23) and at most 20 people.
- Rollback steps are in each migration's header. An enum value cannot be dropped in place; rolling back the enum
  needs the type rebuilt, and only after any `SUMMARY` messages are removed.

## Not included

A coach's summary of their own members needs the coach recorded on each subscription. The app does not hold that
link yet; it comes with the add-member flow that records the coach.
