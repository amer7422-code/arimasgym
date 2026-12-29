# ARIMAS GYM — MAIN REPOSITORY RECONCILIATION


## Current audit addendum — 29 December 2026

**Current source baseline:** `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec`  
**Audit mode:** static/read-only source, documentation, PR and selected production metadata review. No source, database, migration, production setting, deployment or PR was changed by this audit. No live device or full interactive UI session was exercised.  
**CI evidence:** main CI run `517? NOT USED` is not asserted here. The verified full CI run on this exact main SHA is run `#2601`, reported successful on 28 December 2026. A successful CI run is not production acceptance.

### Current architecture and delivery facts

- The current employee UI source is `frontend/` (React + TypeScript + Vite + Tailwind CSS v4); build output is served from `admin-v2/` under `/admin/`. Older descriptions of `admin/app.js` as the current UI are historical.
- Finance continues to use the central `LedgerService`; POS flows include atomic sale/inventory/invoice/payment/audit handling and idempotency protections. Payroll approval and payment locks exist. These facts do not close the accounting and concurrency gaps below.
- The current production target was observed as Render service `arimasgym`, with the latest successful deployment at `4c848e39`, behind main `6fa1b61c`. The Neon production database was PostgreSQL 18.7; 93 migrations were recorded as applied through `20261225050000_exp_01_expenses`. The INV-01 migration `20261225070000_inv_01_costs_suppliers_purchases_transfers` was not applied at the audit point. This is a read-only snapshot, not authorization to migrate or deploy.
- The production migration state and main branch are therefore not interchangeable. A green main/PR CI result does not prove that a migration is applied in production or that the deployed service runs that commit.

### Verified gaps and risks to carry forward

| Area | Current audit finding | Required treatment |
|---|---|---|
| Inventory accounting | Inventory asset recognition, purchase-receipt posting, COGS, and accounting for counts/transfers are incomplete; this was already recognized as deferred by INV-01. | Keep as an explicit finance/accounting release dependency; do not claim inventory-to-GL completion. |
| Financial reporting | Historical-period trial balance, tax application, external refund settlement and consistent revenue/collection/profit definitions remain incomplete or require evidence. | Define accounting/report semantics and acceptance evidence before closing related work. |
| Payroll / HR | Payroll approval/payment locks exist, but payroll-to-cash-session concurrency needs stronger proof; commissions, leave and advances remain incomplete. | Add race/concurrency coverage and keep missing HR capabilities separate from delivered payroll controls. |
| Period controls | A period-close path can bypass the intended REVIEW state. | Treat as a financial control defect requiring owner-approved correction and regression tests. |
| Payment reporting | A payment date filter uses UTC behavior that can misclassify local business-day reporting. | Define branch-local date semantics and add boundary tests. |
| Scope / disclosure | Member balance/detail scope mismatch and financial/KIOSK disclosure risks were identified; debtor reporting after member transfer also needs branch/journal-history reconciliation. | Keep as authorization/privacy/reporting risks; do not mark complete based on route presence alone. |
| Delivery controls | Render deployment/migration behavior and the proposed Docker/GHCR auto-deploy path require review; a deploy hook must not bypass explicit owner deployment approval. | No deploy, production migration or production-setting change without separate explicit owner authorization. |

### PR and integration snapshot

At the audit point, 15 PRs were open. The material stacked delivery chain remains `#344 → #346 → #347 → #348 → #350 → #351 → #352`; preserve its dependency order and reconcile each head against its actual base. PR #345's CI optimization requires artifact-level review and comparison with #164. PR #349's Docker/GHCR path is not production-ready and its deploy-hook behavior must not be treated as authorized automatic deployment. Other open feature PRs are candidates, not main implementation evidence. Recheck live PR state before acting.

### Evidence and limitations

This addendum supersedes the old snapshot as the latest recorded reconciliation baseline, but does not retroactively refresh every historical row below. The detailed sections that follow preserve the 5 December 2026 snapshot for provenance; they must not be read as current inventory unless a row is explicitly supported by the 29 December addendum or rechecked on the exact main SHA. Production metadata was inspected read-only; no production business data was changed. The audit did not run new tests or CI.

---

## Historical baseline — main @ 42267311d232f35e338c13bfbe625a967edcf389 (05 December 2026)

> All sections below this marker preserve the original 5 December 2026 audit snapshot. Historical PR numbers, API/UI inventories, CI results, model lists, and backlog references are not current facts unless independently reconfirmed above or on a newer exact SHA.

## Historical baseline: main @ 42267311d232f35e338c13bfbe625a967edcf389
**Historical snapshot date:** 05 December 2026  
**Purpose:** Evidence-based comparison of canonical specification v1.2.1 against the current main branch.  
**Repository:** `amer7422-code/arimasgym`

> Historical snapshot only. Current audit status and the scope of the 29 December review are recorded in the addendum below; do not use this original snapshot as current implementation or PR state.
>
> **Freshness warning:** this report is a historical snapshot of `main` at `42267311d232f35e338c13bfbe625a967edcf389`. It is not the current main state. Re-run reconciliation against the exact current main SHA and refresh all code, UI, CI, PR and deployment facts before using it for delivery decisions.

## 1. Repository baseline

| Item | Observed |
|---|---|
| Default branch | `main` |
| HEAD | `42267311d232f35e338c13bfbe625a967edcf389` |
| HEAD message | `fix(attendance): expose currency with member balance` |
| Runtime baseline | Node >=22 <23 |
| Backend | NestJS 11.2.12 / TypeScript 5.9.3 |
| ORM | Prisma 6.19.3 |
| Database | PostgreSQL; CI provisions PostgreSQL 16 |
| Admin UI | `admin/index.html`, `admin/app.js`, `admin/styles.css` — vanilla HTML/JS/CSS |
| Flutter apps | Not present in main tree |
| React/Next.js app | Not present in main tree |
| CI workflow | `.github/workflows/ci.yml` |
| CI run on current HEAD | 47503250447 — completed SUCCESS |

The CI workflow runs npm ci, Prisma validation, migrations on an empty PostgreSQL 16 database, schema/migration diff, no-tenant check, lint, typecheck, build, unit tests and E2E tests.

## 2. Main modules found

- `src/auth/`: staff/member token audiences, authentication, guards, staff scope, password/token logic.
- `src/org/`: branches, staff and assignments.
- `src/members/`: member CRUD/search/transfer/statement and leads/follow-ups.
- `src/subscriptions/`: plans, sales, freeze/unfreeze/cancel and state logic.
- `src/finance/`: payment/cash session services and central LedgerService.
- `src/attendance/`: check-in, access decisions and QR.
- `src/entitlements/`: entitlement evaluation.
- `src/member-app/`: OTP/member APIs, not a Flutter app.
- `src/reports/`: summary, expiring, debtors and trial balance/report endpoints.
- `src/audit/`: append-only audit service.
- `src/imports/`: CSV import/dry-run.
- `src/health/`: health endpoints.
- `admin/`: current employee web interface.

## 3. Current API surface observed

| Domain | Existing routes in main | Status notes |
|---|---|---|
| Health | `GET /health/live`, `GET /health/ready` | Present |
| Auth | `POST /auth/staff/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/password`, `GET /auth/me` | Present |
| Branches | `GET/POST /branches`, `PATCH /branches/:id` | Present; inspect branch-scope coverage on mutations |
| Staff | `GET/POST /staff`, `PATCH /staff/:userId`, assignments, password, enable/disable | Present |
| Members | `GET/POST /members`, `GET/PATCH /members/:id`, transfer, statement | Present |
| Leads | `GET/POST /leads`, patch, follow-ups, convert | Present |
| Plans | `GET/POST /plans`, `PATCH /plans/:id` | Present |
| Subscriptions | `POST /subscriptions`, get, freeze, unfreeze, cancel | Present; no dedicated explicit renew route in controller |
| Payments | `GET/POST /payments`, get, refund | Present |
| Cash sessions | list, open, close | Present |
| Attendance | `POST/GET /check-ins` | Present |
| Reports | summary, expiring, debtors, trial balance | Present |
| Audit | `GET /audit-logs` | Present |
| Imports | `POST /imports/members` | CSV dry-run/import |
| Member API | OTP request/verify/refresh/logout, me, QR, visits | Present as API only; sender disabled unless configured |

The exact DTO schemas and service behavior remain the authority for each route. No generated OpenAPI catalog exists in main at this baseline.

## 4. Main UI inventory

The current Admin UI uses seven tabs:
- Reception.
- Members.
- Leads.
- Cash & Payments.
- Reports.
- Import.
- Administration.

Existing UI actions include login/session refresh/logout/password change, branch selection, manual/QR check-in, member search/details, subscription sale/freeze/unfreeze/cancel, payment collection/refund, lead follow-up/convert/status, cash open/close, report filters, CSV import dry-run/commit, branch/plan/staff administration.

Important gaps/risks:
- The current UI is not React/Next.js.
- No Flutter Member App or Staff App.
- Screen coverage is limited to current seven tabs.
- Main does not yet contain the full screen maps and Playwright UI test suite that appear in PR #6.
- Main Admin currently calls existing APIs directly; every call still needs action-by-action verification and negative-state coverage.
- A mismatch between a visually available action and its Backend permission/API must be treated as a defect.

## 5. Database/domain inventory

Main Prisma schema includes the following primary models:
`Branch`, `BranchCounter`, `User`, `StaffAssignment`, `RefreshToken`, `OtpChallenge`, `IdempotencyKey`, `Member`, `Lead`, `LeadFollowUp`, `Plan`, `PlanBranch`, `Subscription`, `SubscriptionFreeze`, `LedgerAccount`, `JournalEntry`, `JournalLine`, `CashSession`, `Payment`, `AccessDecision`, `UsedQrNonce`, `AuditLog`.

Not found in main schema at this baseline:
- Invoice / InvoiceLine.
- CreditNote / CreditNoteLine.
- PaymentAllocation.
- Product / SKU / stock movement / supplier / purchase order.
- Class / booking / waitlist / trainer profile / resource schedule.
- HR / shifts / leave / payroll.
- Notification templates/delivery records.
- Event outbox/inbox.
- File/media object records.
- General person registry/merge/consent domain.

## 6. Capability reconciliation

| Capability | Main status | Evidence / limitation | Backlog |
|---|---|---|---|
| Single organization, multiple branches | IMPLEMENTED | Branch model and scoped staff assignments | Keep; strengthen tests |
| No tenant_id / no RLS | IMPLEMENTED BY DESIGN | Schema comments and CI no-tenant check; app-layer scope | Keep invariant |
| Staff authentication | IMPLEMENTED | Auth module, JWT audience, refresh token model | Add/maintain tests |
| Static RBAC | PARTIAL | Permission map and fixed roles; no custom roles | P0 scope audit; later dynamic roles decision |
| Branch authorization | PARTIAL | Staff scope helpers and service checks exist; audit every endpoint | P0-02 |
| Member profiles | IMPLEMENTED/PARTIAL | CRUD, search, transfer, statement; no merge/media | MEM tasks |
| Leads/CRM | PARTIAL | Lead + follow-ups + conversion; no configurable pipeline/automation | CRM tasks |
| Plans/subscriptions | IMPLEMENTED/PARTIAL | Plans, sale, freeze, unfreeze, cancel; richer renewal/upgrade policy incomplete | SUB tasks |
| Entitlements | PARTIAL | Current evaluator supports branch entry path; not full service entitlement | ACC tasks |
| Access/attendance | IMPLEMENTED/PARTIAL | QR/manual check-in, allowed/denied reasons; one combined decision/visit representation and no class attendance | ACC tasks |
| QR | IMPLEMENTED CURRENT POLICY | Signed one-time QR, 60 seconds per architecture; target 30 sec requires ADR | ACC-QR |
| Ledger | IMPLEMENTED CORE | Double-entry, immutable DB guards, Decimal | Preserve |
| Multi-currency member balance | IMPLEMENTED IN CODE + CI | Fix in commits a1c250f and 5cca3c9; current HEAD CI success | FIN-001 regression guard |
| Payments/refunds/cash | IMPLEMENTED/PARTIAL | Payment, refund, cash sessions; invoice allocation missing | FIN/PAY |
| Invoices/credit notes/allocations | MISSING IN MAIN | Design exists in FINANCIAL-ARCHITECTURE; implementation candidate PR #7 is unmerged and CI failed | FIN-INV |
| Admin Dashboard | PARTIAL | Seven tabs, vanilla JS, real API calls for existing flows; incomplete coverage and UI E2E in main | UI tasks |
| Member App | API ONLY | `/member/*` APIs; no Flutter client; OTP sender disabled unless configured | MOB-M |
| Staff App | WEB ONLY | Admin web UI; no Flutter staff app | MOB-S |
| Scheduling/classes/PT | MISSING | No corresponding modules/models in main | SCH tasks |
| POS/inventory/procurement | MISSING | No corresponding modules/models in main | OPS tasks |
| HR/payroll | MISSING | No corresponding modules/models in main | HR tasks |
| Notifications/background jobs | MISSING/PARTIAL | OTP sender abstraction only; no full notification engine/outbox/worker | EVT/NOT tasks |
| Events/outbox | MISSING | No outbox/inbox domain in main | EVT tasks |
| Device bridge/offline sync | MISSING | No device agent or sync protocol | DEV tasks |
| OpenAPI/versioning | MISSING | No Swagger package/route catalog observed in main | API tasks |
| Reporting | PARTIAL | Four report families; no full analytics/export/read model | REP tasks |
| Audit | IMPLEMENTED CORE | Append-only audit log and service | Extend coverage |
| Observability | PARTIAL | request ID/health/basic logs; structured metrics/error alerting incomplete | OPS-OBS |
| Backup/restore | NOT VERIFIED / RELEASE RISK | Repo docs record current backup limitation and owner decision to defer upgrade; no restore evidence here | OPS-BACKUP |
| React/Tailwind | NOT IMPLEMENTED | PR #8 contains design system docs only; main UI is vanilla JS | UI-ARCH |
| SaaS integration | FUTURE BOUNDARY ONLY | Separate repository; no operational tenant coupling | INT-SaaS |

## 7. Existing open pull requests — do not duplicate or blindly merge

| PR | Title | Current state | What it already contains | Required action |
|---|---|---|---|---|
| #6 | P0 operational verification and dashboard controls | Open, Draft; head `28e3d00`; base main recorded at older SHA `3f6e200`; compare against current main shows divergence | Admin control fixes, branch/finance/member service changes, E2E additions, Playwright UI tests, dashboard/member/staff screen maps, workflows, traceability, observability docs | Rebase/reconcile onto current main, review each diff and test, then close P0 tasks without reimplementation |
| #7 | Invoice, credit-note and payment-allocation schema | Open, Draft; head `023e9dd`; base `execution/permission-check-2026-12-05` | Prisma models/migration, invoice service/controller, allocation/refund integration, tests and supporting docs | Do not recreate. Diagnose recorded CI failure (56 unit pass, 49 E2E pass, 9 E2E fail in run 47498496969); reconcile contract differences and rerun on current main |
| #8 | React + Tailwind design system and migration path | Open, Draft; head `2acf47e`; base `execution/permission-check-2026-12-05` | Frontend design-system documentation; no full React app delivery established | Treat as design decision input; do not claim React implementation |

These PRs are separate candidate work, not part of main. PR #7 and #8 are based on an intermediate branch, and the comparisons against current main report divergence. No PR was merged by this reconciliation.

## 8. Financial correction on main

The multi-currency balance correction is already present:
- `LedgerService.memberBalance(memberId, currency, db)` filters the ledger to one currency.
- Payment/subscription/access/report consumers pass the relevant currency.
- Member statement running balances are separated by currency.
- Debtor reports group by member and currency.
- E2E coverage checks that USD and SDG balances do not mix.
- The TypeScript response type for attendance now includes `balanceCurrency`.

Commits:
- `a1c250f51f680cd4f23946814534b9cea6368fbf`
- `42267311d232f35e338c13bfbe625a967edcf389`

CI run `47503250447` on current main: SUCCESS. Do not reimplement this correction. Keep its regression tests and review any future ledger change against them.

## 9. Current blockers and decisions

1. **PR reconciliation:** PR #6/#7/#8 are not a clean, sequential chain on current main. Inspect/rebase before merge.
2. **Invoice implementation:** design exists; implementation is pending PR #7 and its E2E failures.
3. **Branch scope:** review all services and mutation paths, not only guards.
4. **UI completeness:** seven tabs exist; screen/action coverage is not complete.
5. **Frontend architecture:** current vanilla JS vs proposed React/Tailwind requires ADR and migration plan.
6. **Backup/restore:** no verified recovery evidence; must be a production-readiness gate.
7. **Member OTP:** API exists, sender is disabled until provider configuration; Member App is not built.
8. **API contracts:** no full OpenAPI/API catalog in main.
9. **Events/notifications:** no outbox/inbox/notification delivery engine.
10. **Future operational domains:** scheduling, PT, POS, inventory, procurement, HR, device bridge and offline sync are absent.

## 10. Audit limitations

- This review inspected GitHub main tree, selected source files, Prisma schema, docs, PR metadata and CI run metadata.
- It did not inspect a local working tree or run commands locally.
- It did not connect to the production database or deployment host.
- It did not click through a live deployed UI.
- It did not test real SMS/WhatsApp/payment providers or physical devices.
- It does not prove production backup status, runtime uptime or production data integrity.
- The open PR test outcomes are reported from the recorded workflow runs and must be rechecked when their branches are rebased.

## 11. Immediate execution order

1. Preserve this baseline and canonical v1.2.1.
2. Reconcile PR #6 against current main; review P0 branch scope and real UI actions.
3. Close the remaining branch-scope and UI verification gaps with tests.
4. Diagnose PR #7's nine E2E failures; preserve its invoice schema/service work rather than rebuilding it.
5. Reconcile PR #8's frontend decision; create an ADR before any React migration.
6. Add the 12 living architecture/product catalogs progressively from verified code.
7. Continue with Member App, Staff App, scheduling and other domains in dependency order.
8. Keep backup/restore as a mandatory production readiness gate.

**Audit conclusion:** main has a working, CI-green operational core for branches, staff auth, members, plans/subscriptions, ledger/payments, attendance, reporting, audit, CSV import and a basic Arabic admin web UI. It is not yet the complete platform described by v1.2.1. The next work should reconcile existing PRs and close verified gaps—not recreate already implemented modules.
