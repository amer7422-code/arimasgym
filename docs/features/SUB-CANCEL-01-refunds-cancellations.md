# SUB-CANCEL-01: subscription settings, section 5 "الاسترداد والإلغاء"

Owner's task "إعدادات الاشتراكات" (Dec 23). After upgrades (SUB-CHANGE-01), the owner picked "الاسترداد والإلغاء"
and approved the eight-point design ("اعتمد وابدأ"). Every new rule starts off, and the defaults keep cancelling
exactly as it was before: the whole price is credited back, there is no fee, no time limit and no visit rule, a
reason is required, and no refund is offered.

## 1. What a cancel does

`POST /subscriptions/{id}/cancel` in one transaction, with the member row locked:

1. The settings' rules are checked: the time window from the payment date (the sale's `createdAt`, in the branch
   time zone) and "no cancel after the first visit" (an `ALLOWED` access decision on the subscription). A broken
   rule is refused (409) unless the staff member holds `subscription.cancel.override` and writes `overrideReason`.
2. The subscription becomes `CANCELLED`.
3. The credit back, by `cancelCreditMode`:
   - `FULL` (default): the whole invoice line is credited, as before (credit note; legacy subscriptions without an
     invoice line reverse their journal).
   - `UNUSED`: the unused part, worked out as for upgrades (the share of days left, or the smaller share of sessions
     left), as a credit note for that amount only (`InvoicesService.creditSubscription` now takes an optional
     `amount`). Legacy subscriptions post `SUBSCRIPTION_CANCEL_CREDIT`: Dr 4000 membership revenue, Cr 1100
     receivables.
   - `NONE`: nothing is credited.
4. A cancellation fee above 0 (fixed, or a percent of the price, rounded to the cent) posts
   `SUBSCRIPTION_CANCEL_FEE`: Dr 1100 receivables (member), Cr 4000 membership revenue.
5. Audit `SUBSCRIPTION_CANCELLED` with the reason, credit mode, credit, fee and any passed rules. The outbox event
   `membership.subscription.cancelled` drives the new WhatsApp automation `SUBSCRIPTION_CANCELLED` (off, with the
   ready template "إلغاء الاشتراك").
6. While `cancelRefundNow` is on and the member is left with credit, the answer's `refund` names the payments the
   credit can go back to: payments allocated to the subscription's invoice, newest first, each capped at what is
   left to refund on it, the total at most the credit and the member's credit balance.

The refund itself is not part of the cancel. The member profile offers it as a second step and calls the existing
`POST /payments/{id}/refund` for each payment (needs `payment.refund`, one Idempotency-Key per payment), so the cash
drawer, receipts and ledger record it the way every refund is recorded. Staff without `payment.refund`, or who pick
"keep it as member credit", leave the money as credit on the member's account.

`GET /subscriptions/{id}/cancel-quote` (needs `subscription.cancel`) shows the credit, fee, reason rules, preset
reasons and broken rules before the cancel, and whether the caller may pass them.

## 2. Settings

Settings → إعدادات الاشتراكات → 5. الاسترداد والإلغاء (`subscription.settings.manage`, organization-wide). Columns on
`subscription_settings`:

| Field | Default | Meaning |
|---|---|---|
| `cancelCreditMode` | `FULL` | `FULL`, `UNUSED` or `NONE` |
| `cancelFeeType` / `cancelFeeValue` | `FIXED` / 0 | fixed amount, or percent of price (at most 100) |
| `cancelWindowEnabled` / `cancelWindowDays` | off / 14 | cancel only within these days of payment |
| `cancelBlockAfterVisit` | off | no cancel after the first visit |
| `cancelRefundNow` | off | offer the refund right after the cancel |
| `cancelReasonMode` | `REQUIRED` | `HIDDEN`, `OPTIONAL` or `REQUIRED` |
| `cancelReasons` | six presets | ready-made reasons for the form |

With the reason hidden or optional and none given, the cancel is recorded with the reason "إلغاء الاشتراك".

## 3. Permissions

- `subscription.cancel`: unchanged; also opens the quote.
- `subscription.cancel.override` (new, branch level, owner only by default): passes the time window and the visit
  rule with a written reason.
- `payment.refund`: unchanged; needed for the refund step.

## 4. Not built

- Two-step cancel approval (proposed as a later PR).
- A cancel request from the member app.
- The cancellation fee as its own line in the monthly report.

## 5. Rollback

The migration `20261223090000_sub_cancel_01_refunds` lists its rollback steps. The enum value
`SUBSCRIPTION_CANCELLED` cannot be dropped in Postgres without recreating the type; leaving it is harmless.
