# SUB-INST-01: Instalments and debt (subscription settings section 7, phase 1)

Owner approved phase 1 on 2026-12-24 ("ابدأ المرحلة الأولى") and phase 2, the steps for a late instalment, the same
day ("ابدأ البناء"; SUB-INST-02).

## What it does

Settings > Subscription settings > 7. Instalments and debt. Everything starts off, so selling behaves as before:
a partial payment leaves the rest as debt on the member's account with no schedule.

Turned on:

- **Selling on instalments.** Staff with `subscription.instalment.sell` tick "on instalments" in the sell form
  (member profile). The first part falls due today; the rest are dated parts, every `instalmentIntervalDays`
  days by default, which staff can edit before selling. At most `instalmentMaxCount` parts, first one included.
  The add-member screen offers the same with a partial payment: the payment now is the first instalment, and the
  rest is split equally.
- **Minimum first payment.** A fixed amount or a percent of the price (0 = none). A package can set its own in the
  package form; otherwise the settings' minimum applies.
- **Accounting.** The invoice still carries the full price, as before. The schedule (`subscription_instalments`)
  only splits the debt in time. The payments allocated to the subscription's invoice settle the instalments oldest
  first; each instalment's state (paid, part paid, due today, overdue, upcoming) is worked out when it is read.
- **Early payment.** Allowed by default. Off, an allocation to an instalment sale settles no more than what is due by
  today: a payment aimed at the subscription is refused, and the rest of a general payment stays as credit.
- **Rescheduling.** Staff with `subscription.instalment.reschedule` replace the unpaid instalments with new dates and
  amounts adding up to what is still owed, from today on. Paid instalments stay. The change is audited.
- **Alerts.** Bell cards for instalments due within `instalmentRemindDays` and for overdue ones
  (`instalmentBell`); a warning bar above the dashboard search with the branch's overdue instalments
  (`instalmentOverdueBanner`, for staff with `member.finance.read`).
- **WhatsApp.** Two scheduled automations, `INSTALMENT_DUE_SOON` and `INSTALMENT_OVERDUE`, with the new template
  category `INSTALMENT` and the placeholders `{instalment_amount}` and `{instalment_due_date}`. Both stay off until the
  owner picks a template; two ready-made templates can be loaded.

## Links to other features

- Entry for members who owe money follows the debtor entry rule (SET-DEBT-06), unchanged.
- The two permissions are owner-only until granted in Roles.

## API

- `GET /subscription-settings`, `PUT /subscription-settings`: the nine `instalment*` fields.
- `POST /subscriptions`: optional `instalments` (dated parts).
- `POST /enrollments`: optional `subscription.instalmentCount`.
- `GET /subscriptions/sale-quote`: `instalments` offer, or null while off.
- `GET /subscriptions/{id}/instalments`, `PUT /subscriptions/{id}/instalments` (reschedule).
- `GET /subscriptions/instalments-summary?branchId=`: the dashboard bar.

## Phase 2: a late instalment (SUB-INST-02)

- **The door:** an instalment sale's invoice carries the full price, so the member's balance counts the instalments
  not yet due too. The door now takes what is unpaid of those off the balance (in the branch currency) before the
  debtor entry rule (SET-DEBT-06) judges it. This always applies; it has no switch.
- **Grace days** (`instalmentGraceDays`, 3): an instalment counts as late only after these. Each step below counts its
  late days after them.
- **Follow-up** (`instalmentFollowUp`, off; `instalmentFollowUpDays`, 1): an hourly sweep opens one CALL follow-up on
  the member's file at their home branch per late instalment (`member_follow_ups.instalment_id`, unique), in the
  name of the staff member who sold the instalments. A reschedule replaces the unpaid instalments and clears the link.
- **Booking block** (`instalmentBookingBlock`, off; `instalmentBookingBlockDays`, 7): new bookings for the member, at
  reception and in the member app, are refused with `INSTALMENT_LATE`. `subscription.instalment.override` (owner
  only by default) may still book at reception.
- **Entry stop** (`instalmentEntryStop`, off; `instalmentEntryStopDays`, 14): the door denies with
  `INSTALMENT_OVERDUE`, checked after the outstanding-balance rule.

## Not built

A late fee (a money decision left to the owner), a warning at reception, guest invites by days overdue, a
partial-payment floor, a cheaper package offer, a manager's final review, and carrying a schedule over on a package
change or a transfer.
