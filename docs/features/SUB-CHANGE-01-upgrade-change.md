# SUB-CHANGE-01: subscription settings, section 4 "الترقية والتغيير بين الباقات"

Owner's task "إعدادات الاشتراكات" (Dec 23). After transfers (SUB-TRANSFER-01/02), the owner picked "الترقية" and
approved the design with additions from five reference screenshots ("نعم وضيف ايضا"): a limit on changes per
subscription, locking the editing of changed subscriptions, the credit for transferred subscriptions, a time window
from the payment date with each package's own days, package stages per package type, and a change history with an
indicator. Everything is off until the owner turns it on, as the owner's rule says ("كل شي قابل للتخصيص من الادوار
حسب الصلاحية او التفعيل و التعطيل من الاعدادات").

Before this, a member who wanted a bigger or smaller package had to have the subscription cancelled and a new one sold.

## 1. What a change does

`POST /subscriptions/{id}/change` in one transaction, with the member row locked:

1. The current subscription closes as `CANCELLED` (its sale, invoice and payments stay as they were).
2. The unused part becomes credit: the share of days left, or the smaller share of sessions left for a session
   package, of the credit base (the price paid, the package list price, or nothing, as the settings say), rounded down.
3. The new package is sold through the normal sale (invoice, ledger, eligibility checks) at its price minus the credit.
   It starts today, or the current start date if later, for its full length; or, with "keep the end date", it ends on
   the current end date and its price is prorated. The credit is not counted as a discount.
4. A change fee above 0 posts `SUBSCRIPTION_CHANGE_FEE`: Dr 1100 receivables, Cr 4000 membership revenue.
5. A downgrade credit above the new price is forfeited, or with "credit to the member's account" posts
   `SUBSCRIPTION_CHANGE_CREDIT`: Dr 4000 membership revenue, Cr 1100 receivables.
6. A `subscription_changes` row records both subscriptions, the direction, the credit, the fee, the new price, the
   excess, the reason and any passed rules. The change count moves to the new subscription.
7. The sale counts for the original seller (while still on the branch's staff), or the staff member making the change.
8. Audit rows: `SUBSCRIPTION_CHANGED` on the subscription, `SUBSCRIPTION_UPGRADED` or `SUBSCRIPTION_DOWNGRADED` on the
   member (shown on the member activity timeline). The outbox event `membership.subscription.changed` drives the
   WhatsApp automation `SUBSCRIPTION_CHANGED` (off, with a ready template). The "subscription sold" event and the
   invite-a-friend reward are not sent again for a change.

An upgrade is a new package whose price is the same or higher; a lower price is a downgrade. Refused (409) while
both directions are off or that direction is off, when the subscription is not active or upcoming, while a transfer
request waits for approval, and while upcoming service bookings hold the subscription. Refused (400) for the same
package, a package not sold at the branch or in another currency, and a missing required reason.

`GET /subscriptions/{id}/change-quote?planId=` shows all of this before the change, with the rules it breaks.

## 2. Settings

| Rule | Setting | Default | Behaviour |
|---|---|---|---|
| Upgrades | `changeUpgradeEnabled` | off | The change button on the member profile shows only while upgrades or downgrades are on |
| Downgrades | `changeDowngradeEnabled` | off | |
| Downgrade excess | `changeDowngradeExcess` FORFEIT / MEMBER_BALANCE | FORFEIT | |
| Credit base | `changeCreditMode` PAID / LIST / NONE | PAID | PAID includes the credit the subscription itself came with |
| Transferred subscription | `changeTransferredCredit` TRANSFER_FEE / ORIGINAL_PAID | TRANSFER_FEE | A subscription received by transfer was priced 0 |
| Start | `changeStartMode` TODAY_FULL / KEEP_END | TODAY_FULL | |
| Change fee | `changeFee` | 0 | Added to the member's account |
| Commission | `changeCommission` ORIGINAL_SELLER / CHANGE_STAFF | ORIGINAL_SELLER | |
| Most changes | `changeMaxCount` (0 to 100) | 0 = no limit | Counted along the chain of changes |
| Lock editing | `changeLockEdit` | off | Editing a subscription that came from a change is refused (409) and its edit button hides |
| Time window | `changeWindowEnabled`, `changeUpgradeDays`, `changeDowngradeDays` (0 to 3650) | off, 7, 7 | Counted from the payment date (the sale); a package's own days come first |
| Package's own days | `plans.change_upgrade_days`, `plans.change_downgrade_days` | none | Set for many packages at once with the filter, search and "apply to the selected" |
| Package stages | `changeStageTypeIds` | none | Packages of these types change only within the type: longer to upgrade, shorter to downgrade |
| Reason | `changeReasonMode`, `changeReasons` (up to 20) | OPTIONAL, five ready-made reasons | As the freeze reason |
| History | `changeHistoryEnabled`, `changeHistoryThreshold` (0 to 100) | off, 0 = no indicator | The member profile shows the changes, and a badge once the count reaches the threshold |

## 3. Permissions

| Code | Level | Default roles | What it allows |
|---|---|---|---|
| `subscription.change` | BRANCH | Owner only | Upgrade or downgrade, checked in the member's home branch. A price below the package price minus the credit needs `discount.apply` as any sale |
| `subscription.change.override` | BRANCH | Owner only | Pass the time window, most changes and package stages with a written reason (`overrideReason`, 3 to 500), recorded in the audit row and the change row |

## 4. API

| Route | Permission | Change |
|---|---|---|
| `GET /subscriptions/change-rules` | `subscription.change` | New: the rules the change form needs |
| `GET /subscriptions/{id}/change-quote` | `subscription.change` | New |
| `POST /subscriptions/{id}/change` | `subscription.change` | New, 200, `Idempotency-Key` required |
| `GET/PUT /subscription-settings` | `subscription.settings.manage` (org) | Eighteen new fields |
| `PUT /subscription-settings/plan-change-days` | `subscription.settings.manage` (org) | New: own days for several packages |
| `GET /plans` | as before | `changeUpgradeDays`, `changeDowngradeDays` |
| `GET /members/{id}` | `member.read` | Each subscription adds `planId`, `changeCount`, `changedBy`, `changedAway`, `editLocked`; the member adds `changeCount`, `changeIndicator`, `changeHistory` (amounts only with `member.finance.read`) |
| `GET/PUT /whatsapp/automations/{trigger}` | as before | Trigger `SUBSCRIPTION_CHANGED` |

## 5. Database

Migration `20261223060000_sub_change_01_upgrade`: one automation trigger value, eighteen columns on
`subscription_settings` with check constraints, the five ready-made reasons on the existing row, two columns on
`plans`, `subscriptions.change_count`, the table `subscription_changes`, and the two permission catalog rows. No
existing subscription changes. Rollback steps are in the migration header.

## 6. Not built

- The monthly report does not add change fees as their own line yet.
- Change requests from the member app (the member app has no screens yet).
- Undoing a change.
