# SRV-01 — Services catalogue and free services in packages

Services and bookings, phase 1 of 4. Owner approval: plan and all eight recommendations on 2026-12-17,
"اعتمد التوصيات". Builds on the PKG-02 design §4.4 and §5.6a and its owner decisions D7 to D10 and D13.

Owner rules that apply: every part is linked to the rest of the app, and every field and button can be shown,
hidden or made required from Settings. The whole section is off until the owner turns it on.

## What it adds

### Data (migration `20261218010000_srv_01_services`)
- `service_categories`: name (unique, case-insensitive), colour, order, on or off.
- `services`: for every branch (`branch_id` null, the owner's) or for one branch. Kind `SESSION` (taken by
  appointment) or `FREEZE_DAYS` (adds freeze days; used in phase 3). Interval between appointment starts, session
  length, minutes kept free after a session, people per appointment, price, currency, picture (data URL), allowed
  gender, and the switches "taken by appointment", "show in quick actions" and "show in the member app".
- `service_branch_prices`: the owner's price for an all-branch service in one branch.
- `plan_service_inclusions`: free services a package includes, with a count (1 to 999).
- `subscription_service_balances`: the counts copied into a subscription when it is sold. A later change to the
  package does not change them.
- `service_uses`: one row per use. Append-only (a trigger refuses deletes and every update except the one-time undo).
- `service_settings`: one row, `enabled` (false) and the form layout.
- Five permissions in `permission_catalog`.

### Permissions
| Code | Level | Default roles |
|---|---|---|
| `service.read` | branch | Owner, branch manager, receptionist |
| `service.manage` | mixed | Owner, branch manager (own branch's services; all-branch services are the owner's) |
| `service.redeem` | branch | Owner, branch manager, receptionist |
| `service.reverse` | branch | Owner, branch manager |
| `service.settings.manage` | org | Owner |

They appear in Roles under «الخدمات والحجوزات».

### Rules
- A free service is used only while the subscription is active and not frozen, today is inside its dates, and the
  branch is one the subscription covers (D8). An entry-session package with no sessions left blocks too (D13).
- A branch's own service is used at that branch only.
- A use takes one unit; the count can never go below zero. Recording is idempotent (`Idempotency-Key`).
- Undoing a use is the branch manager's, once per use, with a reason (D9). The unit comes back.
- Units left when the subscription ends are lost (D10).
- A service that an active package includes cannot be turned off; the error names the packages.

### Screens
- `#/services` (menu group «الخدمات والحجوزات»): list with search, status and category filters, counts, create and
  edit form honouring the Settings layout, appointment times preview, picture, categories tab (owner), branch prices
  (owner, all-branch services only).
- Settings → «الخدمات والحجوزات» → «تشغيل الخدمات وتخصيصها» (`service.settings.manage`): on or off, each form field
  hidden/optional/required, each button shown or hidden, and "a note is required when recording a use".
- Package edit screen: «خدمات مجانية ضمن الباقة» (add, count, remove). Package cards show what they include.
- Member file: «الخدمات المشمولة» with what is left per subscription, "Record a use", the reason a use is blocked,
  and recent uses with "Undo".
- Dashboard: a services card with counts and the services marked for quick actions.

### API
`GET/PUT /service-settings`, `GET/POST /service-categories`, `PATCH /service-categories/:id`,
`GET/POST /services`, `GET /services/summary`, `GET/PATCH /services/:id`,
`PUT/DELETE /services/:id/branch-prices/:branchId`, `GET/PUT /plans/:id/services`,
`GET /members/:id/service-balances`, `POST /subscriptions/:id/service-uses`, `POST /service-uses/:id/reverse`.
All are in `docs/openapi.json` under the tag "Services".

## Not in this phase
Bookings, availability and payment (phase 2); notifications, WhatsApp, freeze-days sale, reports and HR links
(phase 3); member app (phase 4); waitlist, recurring bookings, rooms, session packs and commission (later).

## Rollback
Drop the seven tables, the enum, the trigger function, the settings row and the five permission rows (steps are in
the migration header). No existing table is changed except for new foreign keys pointing at the new tables.
