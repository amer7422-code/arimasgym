# SUB-FREEZE-01: subscription settings, section 2 "التجميد"

Owner's task "إعدادات الاشتراكات" (Dec 22). The owner picked freezing as the first section to build after "القواعد العامة"
and approved the design ("اعتمد"), adding: every rule can be turned on or off from Settings and passed only by a role
permission. Builds on MEM-ADD-003 (backdated freeze) and SRV-03 (extra freeze days sold as a service).

## 1. What is built

| Rule | Setting | Default | Behaviour |
|---|---|---|---|
| Freeze days of a new package | `freezeDefaultMaxDays` (0 to 365) | 30 | A package created without a freeze limit starts with it; each package still sets its own |
| Backdated freeze | `freezeBackdateMaxDays` (0 to 60) | 7 | Moved here from section 1, unchanged |
| One minimum freeze for every package | `freezeMinDaysEnabled`, `freezeMinDays` (1 to 90) | off, 7 | No freeze starts when less than the minimum is left. An unfreeze before the minimum still counts the minimum against the allowance; the end date moves by the actual days only |
| Times per subscription | `freezeMaxCount` (0 to 20) | 0 = no limit | Counts every freeze of the subscription |
| No freeze near the end | `freezeBlockLastDays` (0 to 60) | 0 = off | No freeze may start (backdated included) in the last N days before the end date |
| Freeze reason | `freezeReasonMode` HIDDEN / OPTIONAL / REQUIRED, `freezeReasons` (up to 20) | OPTIONAL, six ready-made reasons | The freeze form shows the reasons to pick from and still takes another; REQUIRED needs at least 2 characters |
| Reason for a backdated freeze | `freezeBackdateReasonRequired` | off | A freeze from an earlier day needs a reason even when it is optional otherwise |
| Freeze days used up | `freezeExhaustedAlert` | off | Card `subscriptions.freeze_used_up` in the notification centre (subscriptions source, same receive switch and screen permission) for a subscription still frozen after its allowance ran out |

Every new rule starts off, so freezing behaves exactly as before until the owner turns a rule on.

## 2. Permission

| Code | Level | Default roles | What it allows |
|---|---|---|---|
| `subscription.freeze.override` | BRANCH | Owner only | Freeze past the count, last-days and minimum rules with a written reason (`overrideReason`, 3 to 500). The audit row `SUBSCRIPTION_FROZEN` records `overriddenRules` and `overrideReason`. It does not pass the reason rules or the backdate limits |

## 3. API

| Route | Permission | Change |
|---|---|---|
| `GET /subscriptions/freeze-rules` | `subscription.freeze` | New: the rules the freeze form needs, for staff who cannot open Settings |
| `POST /subscriptions/{id}/freeze` | `subscription.freeze` | Applies the rules; new optional `overrideReason` |
| `POST /subscriptions/{id}/unfreeze` | `subscription.freeze` | Counts the minimum against the allowance when the minimum rule is on; the audit row adds `charged` when it differs from `credited` |
| `GET/PUT /subscription-settings` | `subscription.settings.manage` (org) | Nine new fields |
| `POST /plans` | `plan.manage` | `maxFreezeDays` left out takes `freezeDefaultMaxDays` |

## 4. Database

Migration `20261222200000_sub_freeze_01_settings`: nine columns on `subscription_settings` with check constraints, the
six ready-made reasons on the existing row, and the permission catalog row. No existing subscription or freeze row
changes. Rollback steps are in the migration header.

## 5. Not built (later, each needs its own decision)

- A freeze fee (money policy).
- Freeze requests from the member app, and accepting them automatically (the member app has no screens yet).
- A planned freeze end date and closing finished freezes automatically (needs a scheduled job).
- Freeze lengths in multiples of the minimum (from the owner's reference screenshot).
- Whether a freeze pauses instalments (instalments do not exist yet).
