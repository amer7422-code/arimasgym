# SUB-REASONS-01: Reasons for financial changes

Subscription settings → 10. Reasons for financial changes. The owner said «نعم» to the proposal on 2026-12-24.

## What it does

One place for the ready-made reasons staff pick from when money changes. Each list shows as buttons above the
reason field of its form. A button only fills the field: staff can still write another reason. The lists apply to
every branch.

| Step | Where the reason is typed | When a reason is asked |
|---|---|---|
| Discount at sale | Selling a subscription, adding a member, changing package (when the price is below the package price) | Its mode: hidden (default), optional or required |
| Refund | Member file → payments; cash page | Always (as before) |
| Credit note | Cancelling a paid service booking | As before (the booking's cancel reason) |
| Cancelled point-of-sale sale | Orders page | Always (as before) |
| Seller change | Member file → subscription → change seller | Always (as before) |
| Instalment reschedule | Member file → instalments | Its mode: hidden, optional (default) or required |

The freeze, transfer, package change and cancel reasons keep their own lists in sections 2, 3, 4 and 5; the page
says so.

## Defaults

Nothing changes until the owner edits the section:

- A discount asks for no reason (`HIDDEN`), and keeps none.
- A reschedule reason stays optional (`OPTIONAL`).
- The migration fills each list with a few suggested reasons on the existing settings row.

## Data

- `subscription_settings`: `discount_reason_mode`, `reschedule_reason_mode` (`HIDDEN` | `OPTIONAL` | `REQUIRED`, with a
  check), and six lists of at most 20 reasons of at most 60 letters each. Saving trims spaces and drops repeats.
- `subscriptions.discount_reason`: the reason given for a discount at sale. It is also in the `SUBSCRIPTION_SOLD`
  audit entry.

## API

- `GET /subscription-settings`, `PUT /subscription-settings` (`subscription.settings.manage`): the eight new fields.
- `GET /financial-reasons` (any signed-in staff member): the lists and the two modes, for the forms.
- `POST /subscriptions`, `POST /enrollments` (`subscription.discountReason`), `POST /subscriptions/:id/change`: an
  optional `discountReason`. With the mode `REQUIRED`, a discounted sale without one gets 400.
- `PUT /subscriptions/:id/instalments`: `reason` follows the reschedule mode; with `HIDDEN` it is not kept.

## Not built

- Reasons in the reports: built in SUB-REASONS-02 (Reports → «الأسباب والرسوم»).
- A mode for refunds, credit notes, cancelled sales and seller changes: they always need a reason.
