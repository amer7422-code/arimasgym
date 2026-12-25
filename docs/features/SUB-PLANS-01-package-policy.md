# SUB-PLANS-01: subscription settings, section 9 "سياسة الباقات"

Owner's task "إعدادات الاشتراكات" (Dec 24). The owner said «سياسة الباقات» and sent the reference screen: an
info line ("تحكم في عرض الباقات وترتيب الاشتراكات التابعة لنوع الباقة نفسه") and three switches. Both settings that
are built keep today's behaviour until the owner changes them.

## 1. The settings (Settings → Subscription settings → 9)

| Field | Default | Meaning |
|---|---|---|
| `planTypesFirst` | on | "فصل أنواع الباقات عند إضافة سجل جديد": the add-member form shows the package types as cards first, then the packages of the chosen type (as it always did). Off shows one list of every package, grouped by type. |
| `overlapByType` | off | "منع تداخل اشتراكات نفس النوع": on, a member may hold subscriptions of different package types at the same time (gym and personal training), and a new subscription of the same type starts the day after the current one of that type ends. Off, no two subscriptions of a member overlap, as before. |
| `visitDaysEnabled` | on | PKG-DAYS-01: "عدد أيام الحضور في الباقات": packages may limit the days a member attends. See `PKG-DAYS-01-attendance-day-limits.md`. |

"تعيين قوالب الباقة تلقائياً" (meal and workout templates on subscribing) shows as a switch that cannot be turned
on, with a note that it needs meal and workout templates, which the app does not have yet. It stores nothing.

The section saves only its own fields through `PUT /subscription-settings` (`subscription.settings.manage`).
No new permission.

## 2. What overlapByType changes

Packages without a type count as one type of their own. With the setting on, these checks look only at the member's
subscriptions of the same package type (`src/subscriptions/plan-policy.ts`):

- selling: the overlap check, the "unfreeze first" check and the start of a sale with no start day (queued after
  the latest subscription of the same type);
- unfreezing and moving a subscription's dates: the overlap check;
- transfers: the receiver's frozen check, queueing and overlap check.

At the door, a member with two subscriptions valid today enters on the one that ends first, as before. Personal
training's "needs a gym membership" rule (eligibility settings) can now be met by a gym subscription running at the
same time.

## 3. Database (migration `20261224180000_sub_plans_01_policy`)

`subscription_settings.plan_types_first` (true) and `overlap_by_type` (false). Subscriptions are not changed. The
rollback is written at the top of the migration.

## 4. Not built

- Meal and workout templates (and assigning them on subscribing): a feature of its own.
- The sell form on the member profile keeps one list of packages; the type cards are on the add-member form.
