# SUB-TRANSFER-01: subscription settings, section 3 "التحويل بين الأعضاء"

Owner's task "إعدادات الاشتراكات" (Dec 22). After freezing (SUB-FREEZE-01), the owner asked for section 3, sent a
reference screenshot of "نقل الاشتراكات" and asked for an automatic WhatsApp message to both members ("ترسل رسالة
تلقائيا من وتساب الجيم للعميل و المدعو"). The owner approved the design ("اعتمد وابدأ"): everything off by default, fee 0,
the receiver pays with a switch for the giver, the fee credited to the original seller with a switch for the staff
member doing the transfer, and the two-step approval in a later PR.

Before this, the system could only move a member between branches (`POST /members/{id}/transfer`); no subscription
could change hands.

## 1. What a transfer does

`POST /subscriptions/{id}/transfer` in one transaction, with both members' rows locked in id order:

1. The giver's subscription closes as `CANCELLED` (its sale, invoice and payments stay as they were).
2. The receiver gets a new subscription at price 0 with the days and entry sessions left, starting today (or the
   giver's start date if later). With "start after the current subscription" on, it starts the day after the
   receiver's latest subscription ends.
3. Trainer sessions, invitations, freeze days left and service balances move with it as the settings say. The
   trainer stays only with "keep the trainer" on.
4. A fee above 0 posts one journal entry `SUBSCRIPTION_TRANSFER_FEE`: Dr 1100 receivables on the payer, Cr 4000
   membership revenue.
5. A `subscription_transfers` row records both subscriptions, both members, the days, the fee, the payer, the
   credited seller, the reason and any passed rules.
6. Audit rows: `SUBSCRIPTION_TRANSFERRED` on the subscription, `SUBSCRIPTION_TRANSFERRED_OUT` and
   `SUBSCRIPTION_TRANSFERRED_IN` on each member (both show on the member activity timeline).
7. Outbox events `membership.subscription.transferred_out` and `membership.subscription.transferred_in` drive the two
   WhatsApp automations.

Refused (409) while transfers are off, when the subscription is not active or upcoming, when the receiver is not
active or has a frozen or overlapping subscription, and while upcoming service bookings hold the subscription.

## 2. Settings

| Rule | Setting | Default | Behaviour |
|---|---|---|---|
| Transfers on | `transferEnabled` | off | Nothing changes until it is on; the button on the member profile shows only then |
| Fee type and value | `transferFeeType` FIXED / PERCENT, `transferFeeValue` | FIXED, 0 | PERCENT is of the subscription price, at most 100 |
| Lock the fee | `transferFeeLocked` | off | Staff cannot change the fee in the form; a different fee is refused (400) |
| Who pays | `transferFeePayer` RECEIVER / GIVER | RECEIVER | The member whose account the fee is charged to |
| Who the fee counts for | `transferFeeCredit` ORIGINAL_SELLER / TRANSFER_STAFF | ORIGINAL_SELLER | The seller the monthly report credits |
| Fee in the sales total | `transferFeeInSalesTotal` | off | The monthly report adds transfer fees to sales and shows "of which transfer fees" |
| Fee per seller | `transferFeeBySeller` | off | The seller table of the monthly report adds a transfer-fees column |
| Another branch | `transferOtherBranch` | off | The receiver may belong to another branch |
| Days left | `transferMinRemainingDays` (0 to 365) | 0 = off | No transfer with fewer days left |
| Debt | `transferBlockDebt` | on | No transfer while the giver owes money (the safe default, as the reference screen) |
| No re-transfer | `transferNoRetransfer` | off | A subscription that came by transfer cannot move again |
| Queue | `transferQueueAfterActive` | off | Start after the receiver's current subscription instead of refusing an overlap |
| Reason | `transferReasonMode` HIDDEN / OPTIONAL / REQUIRED, `transferReasons` (up to 20) | OPTIONAL, six ready-made reasons | As the freeze reason |
| What moves | `transferMoveTrainerSessions`, `transferMoveGuestPasses`, `transferMoveFreeze`, `transferMoveServices` | on | Days and entry sessions always move |
| Keep the trainer | `transferKeepTrainer` | off | |

## 3. Permissions

| Code | Level | Default roles | What it allows |
|---|---|---|---|
| `subscription.transfer` | BRANCH | Owner only | Transfer a subscription, checked in the giver's home branch; both members must be in the staff member's scope |
| `subscription.transfer.override` | BRANCH | Owner only | Pass the branch, days-left, debt and no-re-transfer rules with a written reason (`overrideReason`, 3 to 500), recorded in the audit row and the transfer row. It does not pass the reason rule, a locked fee, a frozen or overlapping receiver, or bookings |

## 4. API

| Route | Permission | Change |
|---|---|---|
| `GET /subscriptions/transfer-rules` | `subscription.transfer` | New: the rules the transfer form needs |
| `POST /subscriptions/{id}/transfer` | `subscription.transfer` | New, `Idempotency-Key` required |
| `GET/PUT /subscription-settings` | `subscription.settings.manage` (org) | Twenty new fields |
| `GET /members/{id}` | `member.read` | Each subscription adds `transferredTo` and `transferredFrom` |
| `GET /reports/monthly` | as before | `transferFees` on the currency totals and on sellers, only when the settings show them |
| `GET/PUT /whatsapp/automations/{trigger}` | as before | Two triggers: `SUBSCRIPTION_TRANSFERRED_OUT` (to the giver) and `SUBSCRIPTION_TRANSFERRED_IN` (to the receiver), off like every automation, with ready templates |

## 5. Database

Migration `20261222220000_sub_transfer_01_settings`: two automation trigger values, twenty columns on
`subscription_settings` with check constraints, the six ready-made reasons on the existing row, the table
`subscription_transfers`, and the two permission catalog rows. No existing subscription changes. Rollback steps are in
the migration header.

## 6. Not built (later, each needs its own decision)

- Transfer needs approval, with an optional first approver and a final approver: built in SUB-TRANSFER-02 (`SUB-TRANSFER-02-transfer-approval.md`).
- Transfer requests from the member app (the member app has no screens yet).
- Undoing a transfer.
