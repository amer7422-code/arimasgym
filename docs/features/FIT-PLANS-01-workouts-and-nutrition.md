# FIT-PLANS-01: workouts and nutrition

Owner's approval (2026-12-25): «أجّل الدمج وابنِ التمارين», answering a question that offered workout and nutrition plans
with new tables, in code only. The migration was approved for the build only. Pushing, merging and applying it to
production each need their own yes.

## 1. What it adds

**Club management > Workouts and nutrition** (`#/fitness`), a workouts side and a nutrition side, each with three parts:

- **Members' plans**: the running ones of the branch in view, those that end within 7 days or are over, the history, and
  the members who have a running subscription and no plan yet.
- **Templates**: the club's ready plans. One fills a member's plan in, and can come with a package.
- **Library**: exercises by muscle, with equipment, how to do them and a video link; and meals by time of day, with
  ingredients, what they contain and figures for a portion. Thirty exercises are there from the start; meals start empty.

A plan has 1 to 7 days that repeat. An exercise line has sets, reps, weight, minutes and rest; a meal line has the time of
day and an amount, and each day's calories are added up. An open plan prints on its own and copies as plain words, to
paste into a message.

### FIT-PLANS-02: from the owner's pictures of their present system (2026-12-25)

«صور للتوضيح يمكنك الاستفادة منها». Added without a change to the database:

- **Figures above the members' plans**: running plans, members with a plan and their share of the members with a running
  subscription, the average calories a day (meals) or the plans with a video (workouts), and what was written in 7 days.
- **Filters**: the days a plan was written on, calories a day, with or without a video, and search by phone.
- **Analytics**: new plans by month, who writes them, what the plans hold most and, for meals, bands of calories a day.
- **Library**: how many are offered and how many are switched off, protein, carbs and fat in the list, and a CSV import
  (needs `import.run` too). The file is checked first; one mistake keeps all of it out; a name already there is left.
- **Templates**: calories a day and who wrote each one.

Calories a day are the average over the days whose meals have figures in the library. A trainer's figures count their own
members only.

## 2. The rules

- **One running plan of each kind** per member. Writing another says so first, and ends the running one only on a yes.
- **An ended plan** stays in the history as it was and never changes again.
- **A plan is the member's own copy.** Changing a template or an exercise's name later leaves the plans already given.
- **Nothing in the library is deleted.** What is switched off stays in the plans that use it and is not offered again.
- **A sale** gives the package's templates only when the owner switched it on, only templates that are on, and never over
  a running plan, so a renewal does not wipe out what a trainer wrote. The plan starts with the subscription.
- **Health**: whoever may read the member's health profile sees the injuries (or allergies, for meals), health conditions
  and a missing doctor's clearance while writing. Nothing is copied into the plan or refused by the system.

## 3. Links to the rest of the system

| Part | What happens |
|---|---|
| Member's file | A card with the running plans and earlier ones, and a button for the kind that is missing |
| Trainer workspace | A button that starts a workout plan for one of the trainer's members |
| Package form | The workout and meal template that come with the package |
| Selling a subscription | Gives those templates, as above |
| Health profile | Speaks up while a plan is written |
| Activity log | Every step, in words |
| Member app, later | `GET /member/fitness-plans` answers with the member's own running plans, so they show as soon as the app is built |
| Staff app, later | The routes hold no screen of their own |

## 4. Settings and permissions

- Settings > Subscription settings > 9. Package policy: `assignPlanTemplates` («تعيين قوالب الباقة تلقائياً») and
  `memberAppFitnessPlans` («إظهار الخطط في تطبيق الأعضاء»). The first is off, the second on.
- Settings > Staff and permissions > Customise workouts and nutrition: hide or show each part and button (the figures,
  the analytics, the extra filters and the import among them), the weight, rest
  and note of a line, and say whether a plan's goal, note and last day are asked for or required. The server refuses a
  plan that lacks a required one; a plan that a sale gives is not asked.

| Permission | Default |
|---|---|
| `fitness.library.manage`, `fitness.plan.read`, `fitness.plan.manage` | owner, branch manager |
| `fitness.plan.own` | trainer: reads and writes the plans of members whose running subscription names them |

All can be changed in Roles. Any of the four reads the library and the templates.

## 5. Database (migration `20261225130000_fit_plans_01_workouts_nutrition`)

New tables: `exercises`, `meals`, `fitness_templates`, `fitness_template_items`, `member_fitness_plans`,
`member_fitness_plan_items`, `package_fitness_templates`. Two switches on `subscription_settings` and four permissions.

Additive; no existing row changes. The rollback is written at the top of the migration. Production needs a fresh Neon
backup branch first, and the backup slots are full.

## 6. Not built

- What the member lifted or ate each day, body measurements and progress charts, and so the achievements and adherence
  boards of the owner's pictures: they need tables for it and the members' app to fill them.
- An English name and a portion's weight on a meal (new columns), and a workout assistant that writes plans by itself (a
  paid service).
- A plan that raises the weight by itself from week to week.
- Pictures or videos kept in the app; an exercise holds a link only.
- Alerts in the bell when a plan ends, and sending a plan by WhatsApp from here.
- The member app's own screens. The owner asked on 2026-12-25 that workouts and nutrition show in the members' app once
  it is built («مع ظهور التمارين و التغذية في تطبيق العملاء حين ننتهي من بناءه»), so that app must have this screen.
- Medical or dietary advice. The app keeps what the trainer writes and judges none of it.

## 7. Tests

`src/fitness/fitness.rules.spec.ts`, `src/fitness/library-import.spec.ts`, `test/fitness.e2e-spec.ts`, `FitnessPage.test.tsx` and
`PlanPolicySettingsPanel.test.tsx`. No checks were run locally; verification pending.
