# ARIMAS GYM — Master Delivery & Architecture Plan

**Version:** 1.0  
**Planning baseline:** `main @ 343d243ffdad2051eae2ad86bf4ed2c4c273006f`  
**Date:** 2026-12-07  
**Scope:** Documentation and delivery architecture for `amer7422-code/arimasgym` only.  
**Status:** Proposed consolidated delivery plan; no application code, schema, migration, production service or secret is changed by this document.

> This document connects the approved product scope, canonical engineering specification, current implementation evidence and execution backlog. It does not replace the product owner's approved scope or silently authorize production changes.

---

## 0. Authority, purpose and source of truth

The project has several useful documents with different jobs. They must not compete:

| Concern | Authoritative document |
|---|---|
| Product boundary and owner-approved decisions | [SCOPE.md](SCOPE.md) |
| Engineering rules and complete target requirements | [MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md](MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md) |
| Release sequence, architecture evolution and future extension policy | **This document** |
| Current feature status and evidence | [MASTER-FEATURE-CATALOG.md](MASTER-FEATURE-CATALOG.md) |
| Task IDs, dependencies, files, APIs, tests and acceptance | [EXECUTION-BACKLOG-v1.2.1.md](EXECUTION-BACKLOG-v1.2.1.md) |
| Current domain/model ownership and dependency direction | [DOMAIN-RELATIONSHIP-MAP.md](DOMAIN-RELATIONSHIP-MAP.md) |
| Current database relations and SQL-only constraints | [DATABASE-RELATIONSHIP-MAP.md](DATABASE-RELATIONSHIP-MAP.md) |
| API route/auth/permission contracts | [API-CONTRACT-CATALOG.md](API-CONTRACT-CATALOG.md) and [openapi.json](openapi.json) |
| Current end-to-end journeys | [END-TO-END-WORKFLOWS.md](END-TO-END-WORKFLOWS.md) |
| UI screens/actions | [DASHBOARD-SCREEN-MAP.md](DASHBOARD-SCREEN-MAP.md), [ADMIN-ACTION-CATALOG.md](ADMIN-ACTION-CATALOG.md), and app screen maps |
| Current deployment facts | [RENDER-READINESS-VERIFICATION.md](RENDER-READINESS-VERIFICATION.md) |

**Conflict rule:** owner-approved decisions in SCOPE win. The master specification defines engineering constraints. This plan defines sequencing and extension strategy. The feature catalog defines current capability status. The backlog is the executable task list. A historical audit or market-comparison matrix must not override current code evidence.

A capability has separate states: designed, coded, covered by automated tests, integrated into a user workflow, deployed, and operationally verified. A single green CI run or HTTP 200 does not prove end-to-end product readiness.

## 1. Executive product decision

ARIMAS GYM is the operational management system for **one gym organization with multiple branches**.

- One organization and one operational database; multiple branches are operational, access-control and reporting dimensions.
- No SaaS tenants, `tenant_id`, tenant RLS, or shared database with `arimasgym-platform`. SCOPE S-7 records only a possible future connection; it is not a current feature, dependency or implementation task.
- The owner has organization-wide authority. Staff access is constrained by their role and branch-specific permissions.
- Members have one identity across branches; subscriptions and transactions retain their own branch and currency context.
- The backend remains a NestJS modular monolith until measured operational needs justify extraction.
- Web, member mobile, staff mobile, kiosk and device agents are clients/adapters. They do not own business rules or financial truth.
- PostgreSQL and the backend are authoritative for members, subscriptions, entitlements, access decisions, payments, invoices, inventory and payroll records.

**Product principle:** deliver a safe, complete daily operating core first; then add optional business domains through stable contracts. Do not make every future feature a prerequisite for using the core system.

## 2. Verified planning baseline

The following is the repository evidence at the planning baseline, not a claim that every capability has been production-verified.

| Item | Baseline observation |
|---|---|
| Main | `343d243ffdad2051eae2ad86bf4ed2c4c273006f` |
| Main CI | The push workflow for this SHA completed successfully |
| Database test parity | CI now uses PostgreSQL 18, matching the production major version |
| Backend | NestJS / TypeScript / Prisma modular monolith |
| Data | PostgreSQL 18; Prisma schema plus SQL migrations, triggers and constraints |
| Current UI | Arabic RTL Admin console in `admin/`, HTML/CSS/JavaScript |
| API contracts | OpenAPI 3.1, 63 operations in the current documented inventory, typed response schemas and drift verification |
| Current operational domains | Organization/staff, members/leads, plans/subscriptions, entitlements/access, finance, audit, reports, imports and member API |
| Mobile | No Flutter member or staff client is present |
| External delivery | Member OTP production provider remains disabled/unconfigured |
| Events and jobs | Event contracts are documented; transactional outbox, dispatcher and worker runtime are not implemented |
| Data protection | A tested external backup and restore procedure is not evidenced |
| Observability | Health/readiness exists; full error tracking, alerting and operational monitoring remain incomplete |
| Deployment | Render auto-deploys main; application startup applies pending Prisma migrations. Production migration risk must be treated as a release gate. |
| Governance | The main branch protection flag was reported disabled at review time; confirm policy before enabling it. |

### 2.1 Recent main changes already included

The baseline includes merged work from PRs #74 and #76–#81:

- #74: database-level immutability for posted payments and closed cash sessions, with a narrowly allowed open-to-closed transition.
- #76: CSP, Permissions-Policy, COOP and production HSTS response headers.
- #77: stronger scrypt parameters and rehash-on-successful-login for legacy password hashes.
- #78: branch-specific permission narrowing, not merely a union of all permissions held somewhere.
- #79: Render configuration alignment and direct Neon connection for migrations.
- #80: correct left-to-right phone-number rendering in the RTL console.
- #81: PostgreSQL 18 in CI and matching living documentation.

Do not reimplement these changes. Preserve their tests and invariants.

### 2.2 Open PR requiring reconciliation

PR #75 is still open. Its configurable expiring-subscription filter has a review finding: the displayed heading remains hard-coded to seven days when the selected filter differs. The branch CI being green does not resolve this UI correctness defect. Resolve/review this PR before overlapping report work.

### 2.3 Immediate operational risk

The production deployment is not equivalent to a release-ready system. The deployment identity has not been independently reconciled to main by AUD-002, and backup/restore proof is absent. SCOPE decision S-8 records the owner's temporary choice to defer the paid backup upgrade until the project is complete; this plan preserves that decision as an acknowledged pilot risk. It does not describe the current pilot as hardened, and it makes a verified backup/restore a mandatory gate before wider rollout, production data cutover or valuable data expansion.

## 3. Target architecture

### 3.1 Six logical layers

| Layer | Responsibility | Main rule |
|---|---|---|
| Experience | Admin web, member app, staff app, kiosk, public site | Presentation only; no authoritative business rules |
| Edge and devices | QR/barcode readers, turnstiles, RFID, GymBridge Agent | Translate device protocols into authenticated commands/events; never post ledger entries |
| API and application | REST controllers, DTO validation, auth, permissions, branch scope, idempotency, application orchestration | Stable contracts; all writes pass through application/domain services |
| Domain core | Organization, members, membership, access, finance and future operational domains | Each module owns its rules and data writes |
| Shared platform | Audit, outbox, jobs, files, notifications, observability, imports/exports | Reusable infrastructure, not a second source of business truth |
| Data | PostgreSQL, object storage, optional cache, agent-local SQLite | PostgreSQL is authoritative; external storage is for files; cache is disposable |

### 3.2 Domain module map

**Current modules — preserve and extend in place:**

- Identity and security: users, staff authentication, sessions, RBAC and branch-specific permissions.
- Organization: branches, staff assignments and plans.
- Members and CRM foundation: member records, leads, follow-ups and conversion.
- Membership: subscriptions, lifecycle and immutable sale-time terms.
- Entitlements and access: entitlement evaluation, QR nonce protection, access decisions and check-in.
- Finance: chart of accounts, journal entries/lines, payments, refunds, cash sessions, invoices, credit notes and allocations.
- Reporting, audit, imports and health/readiness.
- Member API: OTP contract, member profile, QR and visits; delivery provider/client remains incomplete.

**Future domains — separate modules with explicit ownership:**

| Future domain | Owns | Integrates with |
|---|---|---|
| Scheduling | Resources, availability, reservations, holds, capacity, waitlists | Branches, members, entitlements, trainers, notifications |
| Classes | Class definitions, sessions, attendance and booking policies | Scheduling, member entitlements, staff roles |
| Training & Wellness | Trainer profile, PT sessions, workout programs, exercise library, progress/measurements and optional coach-authored nutrition plans | Scheduling, members, entitlements, files/consent; optional employee profile link |
| Product catalog | Products/services, categories, SKU/barcode, price lists and tax classification | POS, inventory, procurement, training services |
| Commerce/POS | Cart, sale, returns and receipt workflow | Product catalog, finance, inventory, discounts, branch |
| Expenses | Expense claims, approvals, attachments and posting requests | Finance LedgerService, branch, audit, files |
| Inventory | Locations, stock movements, counts, adjustments, transfers and reservations | POS, procurement, reports |
| Procurement | Suppliers, purchase orders, receiving and supplier invoices | Inventory, accounts payable, finance |
| HR | Employee profile, employment lifecycle, documents, leave and shifts | User identity, branch, scheduling, payroll |
| Payroll | Payroll periods, calculation, approvals and payouts | HR, finance, audit; jurisdiction-specific rules |
| Notifications | Templates, preferences, provider adapters, delivery state | Outbox, members, staff, booking and finance events |
| Files and consent | File metadata, object storage references, consent and retention | Members, HR, invoices and documents |
| Operations | Tasks, maintenance, incidents and shift handover | HR, inventory, audit, notifications |
| Analytics | Defined read models and business metrics | All domains through authorized read paths |

A new module is not approved merely because it has a folder. Its proposal must name its model ownership, public service contract, dependencies, API operations, permissions, screens, events, tests, migration and rollback plan.

### 3.3 Target repository shape — incremental, not a migration project

Do not move the existing codebase wholesale. Keep current `src/<module>` and `admin/` paths stable while building features. The following is a target shape for new work:

```text
arimasgym/
├── src/
│   ├── auth/                 # identity, sessions, permissions
│   ├── org/                  # organization, branches, staff assignments
│   ├── members/              # member identity and profile
│   ├── leads/                # CRM acquisition
│   ├── subscriptions/        # plans and subscription lifecycle
│   ├── entitlements/         # shared eligibility decisions
│   ├── attendance/           # access decisions and visit records
│   ├── finance/              # single ledger, invoices, payments, cash
│   ├── catalog/              # future product/service catalogue
│   ├── inventory/            # future stock movements and locations
│   ├── pos/                  # future retail checkout and returns
│   ├── procurement/          # future suppliers and receiving
│   ├── expenses/             # future controlled expense workflows
│   ├── reports/
│   ├── audit/
│   ├── imports/
│   ├── scheduling/           # future
│   ├── classes/              # future
│   ├── training/             # future PT, workouts, nutrition and progress
│   ├── hr/                   # future
│   ├── notifications/        # future
│   ├── files/                # future
│   ├── operations/           # future
│   └── common/               # technical primitives only
├── admin/                    # current console; preserve as fallback
├── frontend/                 # approved React + TypeScript + Vite + Tailwind source
├── admin-v2/                 # generated static output served at /admin-v2/ after acceptance
├── apps/
│   ├── member/               # future Flutter client
│   ├── staff/                # future Flutter client
│   └── kiosk/                # future restricted kiosk/PWA if needed
├── agents/
│   └── gymbridge/            # future Node.js + SQLite device bridge
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── test/
├── scripts/
├── docs/
└── .github/workflows/
```

This is a logical target, not an instruction to create empty folders or convert to a monorepo now. Introduce `apps/` when the first separately built client is approved and its build/test/deploy pipeline is ready. Avoid premature workspace tooling.

### 3.4 Dependency direction

Allowed direction:

1. Experience clients call API contracts.
2. Controllers authenticate, authorize and validate; they delegate to application services.
3. A domain module owns writes to its models and enforces invariants.
4. Cross-domain workflows use explicit application facades/service contracts, not direct writes into another module's tables.
5. Shared infrastructure may be called by domains; shared infrastructure must not contain domain policy.
6. Reporting reads use authorized query services/read models; they do not mutate domain state.
7. External providers/devices connect through adapters.

Reject circular module dependencies, hidden cross-module writes and client-side business-rule duplication.

## 4. Extension contracts that keep future work easy

### 4.1 Branch and identity contract

Every branch-owned record must define its branch semantics: created-at branch, operational branch, home branch, or allowed branch set. These meanings are not interchangeable. Every new endpoint must specify branch scope and negative cross-branch tests.

A person may later have member, employee, trainer, guardian or emergency-contact roles. Do not merge the current `User` login identity and `Member` business profile into one table. If a shared person registry is introduced, do it through a reviewed identity-resolution design and data migration; do not block current operations on it.

### 4.2 Entitlement contract

Keep one server-side entitlement evaluator as the policy point. Add new actions through versioned, testable action contracts, for example:

- `ENTER_BRANCH` — current capability.
- `BOOK_CLASS` / `ATTEND_CLASS` — future class products.
- `BOOK_PT` / `ATTEND_PT` — future personal training.
- `USE_SERVICE` — future add-ons and bookable services.
- `USE_DAY_PASS` — future visitor/day-pass product.

A new product must define its own eligibility inputs, limits, consumption point, expiry, branch scope, cancellation/refund behavior and audit trail. Day passes, guest passes, class packs and PT sessions should extend this contract rather than create parallel eligibility engines. Never create a separate entitlement rule in the mobile app, kiosk or POS.

### 4.3 Scheduling contract

Scheduling is a shared domain, not a feature-specific calendar copied into each module. It must support branch-local time zones, resources, trainer availability, capacity, reservation holds, cancellation windows, waitlists and no-show policy.

Prevent double booking at the database/transaction level under concurrency. Evaluate PostgreSQL exclusion constraints or a transaction/locking strategy during SCH-001 design; document extension requirements (including any required PostgreSQL extension) before choosing. A client-side availability check is never sufficient. Member access decisions, gym visit sessions (entry/exit) and class attendance are separate records; live occupancy must use explicit visit-session closure/timeout policy, not infer exits from check-in decisions.

### 4.4 Financial contract

- `LedgerService` remains the only writer of journal entries and lines.
- Each posted entry balances within one currency; currencies are never summed without an explicit conversion record.
- Payment, invoice, allocation, credit note, refund and journal entry remain distinct facts.
- All money writes are atomic, idempotent, auditable and branch/currency validated.
- New POS, procurement, payroll, expense and payment-provider workflows must use the existing ledger; no parallel wallet, cash ledger or POS ledger.
- Inventory valuation and supplier payable accounting require explicit accounting design before implementation. Do not assume stock cost or supplier balances from product quantities alone.
- Tax remains disabled/zero until an owner-approved jurisdiction, rate, effective date, inclusive/exclusive policy, rounding and invoice display decision is documented.

### 4.5 Event, job and notification contract

Audit logs are evidence of what happened; they are not a message broker. The event catalog is defined, but runtime delivery is not present.

When a committed transaction must trigger reliable downstream work, add a transactional outbox in the same database transaction. Then add an idempotent dispatcher/worker with bounded retries, dead-letter handling, monitoring and replay policy. Do not publish an event before the source transaction commits. Do not make critical payment/access/booking correctness depend on a delayed notification.

Start with the smallest reliable worker topology. Add Redis/BullMQ only when the chosen job/queue requirements justify it; do not introduce Redis as a prerequisite for the current core.

### 4.6 Files, consent and privacy contract

Store file bytes in object storage; keep metadata, owner, branch, classification, checksum, retention and access policy in PostgreSQL. Never store public permanent links to private member/HR documents. Consent must record purpose, subject, channel, version, timestamp and withdrawal. Define retention/deletion rules before collecting sensitive documents or health/fitness data.

### 4.7 Device and offline contract

Each vendor/device family gets an adapter with explicit model, protocol, authentication, firmware assumptions and conformance tests. Do not couple ZKTeco/RFID/ESC-POS protocol details to membership or finance services.

A future GymBridge Agent may use Node.js and SQLite for local buffering and device connectivity. It must have device identity, signed/authenticated communication, monotonic event IDs, retry, deduplication, clock-drift handling, health status and reconciliation. Offline access grants, if ever approved, must have bounded validity and a documented revocation/replay policy. The agent is never authoritative for ledger balances or payment state.

### 4.8 API and client contract

- Current routes remain stable; do not add `/api/v1` solely for naming consistency. Follow [API-VERSIONING-DECISION.md](API-VERSIONING-DECISION.md).
- OpenAPI remains generated/verified against actual controllers and permissions.
- Independently released mobile clients require compatibility tests and a documented deprecation policy.
- Generate typed client contracts from OpenAPI where practical; do not copy domain rules into generated clients.
- Use separate staff and member auth audiences. The member app must never receive staff privileges.

### 4.9 Module activation and safe rollout

- Register a module in the NestJS composition root only when its implementation and tests are ready; do not create placeholder modules or empty schema ahead of a use case.
- A feature is not active because a screen exists. Its server-side capability, permission, branch scope, data migration, API contract and operational owner must all be ready.
- Use a small owner-controlled release switch only when a staged rollout or beta period is actually needed. Add branch-level activation only when the business requires different branches to adopt at different times.
- Do not introduce tenant-level feature flags, a general-purpose feature-flag service or a configuration microservice for this single-organization system.
- A disabled module must not accept writes from hidden/direct API calls. The backend enforces availability; hiding a menu item is only presentation.
- Rollback may disable a new workflow, but must preserve financial, audit, access and inventory history. Never roll back by deleting posted records.
- Update the feature catalog and integration matrix when a module moves from planned to implemented, and only mark it end-to-end after all applicable acceptance evidence exists.


- Current routes remain stable; do not add `/api/v1` solely for naming consistency. Follow [API-VERSIONING-DECISION.md](API-VERSIONING-DECISION.md).
- OpenAPI remains generated/verified against actual controllers and permissions.
- Independently released mobile clients require compatibility tests and a documented deprecation policy.
- Generate typed client contracts from OpenAPI where practical; do not copy domain rules into generated clients.
- Use separate staff and member auth audiences. The member app must never receive staff privileges.

## 5. Product delivery hierarchy and release gates

This is the recommended delivery sequence. Later domains may be designed in parallel, but implementation must follow dependency gates.

### Phase 0 — Baseline and delivery governance

**Purpose:** eliminate uncertainty before further implementation.

- Reconcile PR #75 and its review finding.
- Update planning baseline to main SHA `343d243`.
- Reconcile backlog statuses for PRs #74 and #76–#81.
- Complete AUD-002 by independently verifying the deployed Render commit against main and recording live readiness evidence.
- Establish one source-of-truth document per concern and remove contradictory status claims.

**Exit:** clean requirement/status baseline; open PR disposition; deployment identity evidence; no duplicate task planned.

### Phase 1 — Production hardening before wider rollout (P0 release gates)

**Purpose:** protect data and make failures detectable before expanding production use. The limited current pilot may continue under the temporary risk acceptance recorded in SCOPE S-8; this plan does not silently change that owner decision or authorize a paid provider upgrade.

- Select and configure a backup approach with documented RPO/RTO.
- Produce an encrypted external backup independent of the database provider.
- Perform a restore rehearsal into an isolated database and record evidence.
- Add error tracking with sensitive-data scrubbing, deploy/service alerts and uptime monitoring.
- Complete MFA for privileged staff per SEC-004, including encrypted secrets and one-time recovery codes.
- Select and verify a real member OTP provider before enabling member login.
- Define secret rotation, access review and incident response.
- Define safe migration/release procedure: backup verified, migration reviewed, compatibility checked, deploy health confirmed, rollback/forward-fix decision documented.
- Review main branch protection and required CI/review policy.

**Exit:** backup restore test passes before wider rollout/cutover; alerting works; privileged access is protected; OTP provider is verified or member app remains explicitly unavailable; production deploy identity and migration procedure are known.

**Important:** SCOPE S-8's temporary pilot deferral remains in force unless the owner changes it. The release gate is not waived: do not expand production data or claim hardened readiness until backup/restore is proven. Any provider-plan or production-setting change needs separate operational authorization.

### Phase 2 — Finish the daily operating core (P0/P1)

**Purpose:** make the current web product dependable for routine gym operations.

- Finish UI-001 action-by-action reconciliation; every visible action works or is explicitly disabled/marked planned.
- Close FIN-INV-004: reconcile invoices, allocations, payments, refunds, member receivables and ledger per member/branch/currency.
- Complete invoice and credit-note issue workflows only after immutable backend contracts, numbering, posting, permissions and reversal rules are defined.
- Complete report filter consistency, export calculations and currency/time-zone tests.
- Complete role × branch × state browser/E2E coverage for core screens.
- Resolve the F-37 cross-currency outstanding-balance access policy: never combine unlike currencies; document whether entry is blocked by any currency balance or only the relevant branch currency, then add negative tests.
- Verify receptionist and accountant daily flows, cash open/collect/refund/close, member registration, subscription sale/renewal/freeze and access denial.
- Define and test data import/export and operational reconciliation procedures.
- Prepare any production cutover as a controlled migration: profile source data, map branches/currencies/plans, normalize identities, dry-run, review duplicates, import through canonical services, reconcile opening balances and totals, then sign off before switching operations.
- Resolve remaining form-level loading, validation, expired-session, retry and empty/error states.

**Exit:** an authorized user can complete every core daily journey from the current Admin UI, with correct permissions, ledger effects, audit records, error recovery and CI evidence. No critical flow depends on manual database edits.

### Phase 3 — Stabilize experience and client foundations

**Purpose:** improve client delivery without destabilizing the backend.

- Keep the current Admin console until feature parity is proven.
- Follow the accepted UI-003 decision: React + TypeScript + Vite + Tailwind in `frontend/`, built to `admin-v2/` and previewed at `/admin-v2/`; preserve `/admin/` until parity and cutover acceptance. The initial Next.js proposal in `docs/plan/SYSTEM-ARCHITECTURE.md` is superseded for the authenticated Admin console. Do not rewrite domain logic.
- Establish shared design tokens, RTL/LTR, accessibility, API client, auth/session handling, forms, tables and error/loading patterns. Do not create a second Admin client under `apps/admin-web`; keep the accepted `frontend/` + `admin-v2/` path.
- Build the Member App only after OTP, screen contracts and API compatibility are ready.
- Build the Staff App after role workflows and staff actions are stable; do not merely mirror the Admin dashboard.
- Keep kiosk as a restricted, minimal client with a dedicated role/device policy.

**Exit:** clients consume stable APIs; browser/mobile tests cover critical journeys; current console is not removed until replacement parity and cutover acceptance pass.

React migration is a modernization track, not a prerequisite for safe operation if the existing console meets Phase 2 acceptance.

### Phase 4 — Scheduling, classes and personal training

**Purpose:** add bookable services using one shared scheduling engine.

Order:
1. Resource and availability model.
2. Conflict-safe reservations/holds.
3. Class catalogue and recurring sessions.
4. Capacity, booking, cancellation windows and waitlist.
5. Class attendance and no-show handling.
6. Trainer profile and availability.
7. Personal training and service sessions.
8. Wellness extensions such as coach-authored nutrition plans and progress tracking only after consent, data-retention and privacy controls are approved.
9. Class packs/session bundles and entitlement consumption.
10. Member/staff booking interfaces. Before reliable external reminders or waitlist messages are enabled, implement the minimal transactional outbox/worker contract (EVT-002); booking correctness itself remains synchronous and database-authoritative.

**Exit:** no double booking under concurrent requests; all bookings respect branch, member status, entitlement, capacity, trainer/resource availability and cancellation rules; attendance is distinct from access check-in.

### Phase 5 — Commerce, POS and inventory

**Purpose:** support retail without creating a second finance system.

Order:
1. Independent product/service catalogue, categories, SKU/barcode, branch price lists, tax classification and discount permissions.
2. Inventory locations and movement ledger, independent of the POS screen.
3. Stock reservation/consumption, counts, adjustments and transfers.
4. POS sale/return with idempotent transaction orchestration using catalogue + inventory + finance contracts.
5. Supplier and purchase-order workflow with receiving into inventory.
6. Supplier invoices, accounts payable and vendor settlement through a separately reviewed finance contract.
7. Inventory valuation and cost-of-goods accounting.
8. Expense management can be delivered as a separate finance extension after FIN-INV-004; it must not be coupled to POS or block the inventory foundation.
9. Branch stock reports and low-stock notifications.

**Exit:** a sale/return/receiving workflow is atomic or has a documented recoverable saga; stock is movement-based and auditable; finance, payment, invoice, tax and stock reconcile. No silent stock overwrite or negative stock behavior.

### Phase 6 — HR and internal operations

**Purpose:** distinguish employment management from login accounts.

Order:
1. Employee profile and employment status, linked optionally to User.
2. Employment documents and privacy policy.
3. Shifts and employee attendance, separate from member attendance.
4. Leave, approvals and staff tasks.
5. Maintenance, incidents and handover.
6. Payroll design only after country-specific labor, tax, currency and approval policies are confirmed.
7. Payroll calculation and payout through LedgerService.

**Exit:** employee records are private and branch-scoped; attendance corrections are audited; payroll is never released without approved rules and reconciled accounting.

### Phase 7 — Engagement, automation and analytics

- Lead pipeline improvements, referral and loyalty rules.
- Notification preferences, templates, delivery adapters and status.
- Subscription reminders, booking reminders, waitlist promotion and low-stock alerts.
- Campaigns and promotions with consent, audience filters, expiry, usage limits and audit.
- Exports and scheduled reports.
- Retention, churn, occupancy and branch-performance analytics with documented calculation sources.

**Exit:** each automated action is consent-aware, idempotent, observable, retryable and never treated as proof of payment or access.

### Phase 8 — Devices, offline and advanced intelligence

- Device compatibility matrix and lab validation.
- Vendor adapters and GymBridge Agent.
- Offline buffering, replay protection, sync reconciliation and operator tooling.
- Bounded offline access policy only after threat/risk review.
- AI follows the separate staged delivery track in §13 and backlog EPIC P; it is not inherently gated on device/offline delivery. Each use case must pass its own core-security, privacy, evaluation and operational gates.

**Exit:** device failures do not corrupt core records; retries cannot duplicate attendance or money; offline conflicts are reconciled; AI has no autonomous authority over finance, access, prices or permissions.

## 6. Feature classification: release core vs add later

The existing 50-feature catalog remains the product inventory. Its current implementation status must be read from MASTER-FEATURE-CATALOG, not the older competitor matrix.

| Category | Features | Delivery rule |
|---|---|---|
| Core daily operations | F-01–F-11, F-32, F-37, F-42 | Complete the missing layers and release gates; do not call them all complete merely because core code exists |
| Core experience completion | F-06, F-09, F-12, F-14 | Finish finance/UI/report gaps; English/LTR can be phased if Arabic operations are accepted first |
| Member self-service | F-13, F-26 | Requires OTP provider, app client, privacy and support flow |
| Membership product extensions | F-18, F-31 | Day passes, trials, class packs and session bundles extend the entitlement contract; they do not block the daily core |
| Scheduling and training/wellness | F-16, F-17, F-29–F-30, F-43, F-45–F-47 | Add after scheduling and entitlement extension contracts |
| Commerce and finance expansion | F-19, F-21, F-33, F-49 | Add after invoice/ledger reconciliation and stock/payables design |
| HR and staff operations | F-22, F-25, F-34 | HR foundation first; trainer commissions and payroll need explicit calculation/approval policy |
| Facilities and operations | F-48 | Equipment register, maintenance lifecycle, safety inspections and work orders |
| Engagement and analytics | F-15, F-23, F-28, F-35, F-36, F-38, F-50 | Add after outbox, consent, event and reporting contracts |
| Member safety and profile | F-39 | Emergency contacts and alerts require explicit privacy, access and retention controls |
| Devices and access expansion | F-20, F-44 | Add after device adapter and offline/security policy |
| Member acquisition and compliance | F-40, F-41 | Staff-approved registration and digital waivers require duplicate, consent, signature and retention controls |
| Public experience and data portability | F-24, F-27, F-41 | Add with export permissions, public-site scope, consent/e-signature and file retention |

### 6.1 Additional candidate features (not yet committed)

The complete feature tree (all domains, F-01 to F-113) and the feature intake process used when the owner requests a feature are maintained in [FEATURE-TREE-AND-INTAKE-v1.0.md](FEATURE-TREE-AND-INTAKE-v1.0.md).

These are useful future candidates, not new release blockers. Add them to the feature catalog only after owner prioritization:

- Guest pass, visitor registration and day pass.
- Family, corporate and sponsored memberships.
- Membership add-ons and service bundles.
- Referral codes, loyalty points and rewards.
- Gift cards and controlled member credit.
- Member self-service freeze/cancel requests with staff approval rules.
- Digital waiver, consent and e-signature with immutable version history.
- Equipment lifecycle, warranties and maintenance schedules.
- Explicit gym visit sessions with entry/exit, occupancy timeout and reconciliation; never infer a member's exit from a successful access decision.
- Member emergency contacts and safety alerts with access restrictions.
- QR self-registration with staff approval, duplicate detection and anti-abuse controls.
- Coach-authored nutrition plans, body measurements and progress-photo history with explicit consent and retention.
- Branch opening hours, holidays and capacity policies.
- Staff onboarding, credentials and training records.
- Member support tickets and complaint resolution.
- Data retention, export request and privacy-request workflows.
- Multi-channel message templates with opt-in/opt-out and delivery audit.
- Financial close periods, expense claims and supplier payable ageing.
- Audit/exception dashboard for suspicious access, refund and permission activity.

Do not build these as one generic “miscellaneous” module. Assign each candidate to its owning domain and dependency chain.

## 7. Data and migration evolution rules

1. PostgreSQL remains the source of truth. Prisma schema and SQL migrations are reviewed together.
2. Every model has one owning domain. Cross-domain references use explicit foreign keys or application contracts; ownership is not shared.
3. Every new branch-owned model states its branch semantics and indexes.
4. Financial, audit and access histories are immutable where specified; corrections are reversals or explicit compensating actions.
5. Use expand → migrate/backfill → verify → contract for breaking schema evolution. Do not drop/rename a production column in the same step that new code first expects the replacement.
6. Every migration includes empty-database CI, production-like migration rehearsal, data backfill validation, rollback/forward-recovery plan and backup proof.
7. Do not change currency precision, account semantics, subscription snapshots or branch access rules without domain regression and owner review.
8. Define retention and cleanup for OTP challenges, idempotency keys and used QR nonces before scale increases.
9. Use object storage for private files; use Redis/cache only when a measured need exists.
10. Do not add `tenant_id`, RLS or shared database dependencies from the separate SaaS repository.

## 8. Testing and acceptance pyramid

Every feature is verified at the levels that apply:

- **Domain/unit:** deterministic state transitions, money arithmetic, entitlement, date/time and policy.
- **Database/integration:** PostgreSQL constraints, migrations, triggers, transaction rollback, locks and concurrency.
- **API contract:** OpenAPI parity, DTO validation, response schemas, error codes, auth audience, permissions and branch scope.
- **Workflow E2E:** happy path, denial, invalid input, duplicate request, retry, concurrent request, rollback and audit/ledger effects.
- **UI/client:** role, branch, loading, empty, error, expired session, retry, responsive layout, RTL/LTR and accessibility.
- **Provider/device:** timeout, failure, retry, duplicate callback, signature/authentication and reconciliation.
- **Production operations:** deployment identity, health/readiness, backup/restore, alert delivery, monitoring and incident recovery.

High-risk finance, permission, authentication and access changes require negative and concurrency tests, not only happy-path coverage.

## 9. Definition of done

A task is DONE only when all applicable items are satisfied:

- Requirement and owner are clear.
- Existing capability and PRs were checked; no duplicate implementation.
- Domain owner and allowed dependencies are documented.
- API, permissions, branch scope and error behavior are specified.
- Database effects and migration safety are reviewed.
- Audit, ledger, entitlement and event effects are explicit.
- UI/client states and user feedback are implemented.
- Automated tests run in CI on PostgreSQL 18.
- Documentation and traceability are updated in the same change.
- Deployment/operational evidence is recorded where relevant.
- Rollback or forward-recovery approach exists for risky changes.

Statuses must not be collapsed: PLANNED ≠ CODED ≠ TESTED ≠ INTEGRATED ≠ DEPLOYED ≠ OPERATIONALLY VERIFIED.

## 10. Release readiness gates

A general production release must not be declared ready until:

- [ ] AUD-002 deployed revision is independently matched to reviewed main.
- [ ] Encrypted backup exists outside the primary database provider.
- [ ] Restore rehearsal into an isolated database succeeds and is timed.
- [ ] Monitoring, error tracking and actionable alerts are tested.
- [ ] Privileged staff MFA and owner recovery path are verified.
- [ ] Member OTP provider is verified before enabling member sign-in.
- [ ] Main branch protection and required CI/review rules are approved.
- [ ] Production migrations have a reviewed release procedure and recovery plan.
- [ ] Core workflows pass acceptance in a production-like environment.
- [ ] Any required legacy-data migration has a signed dry-run, duplicate review, branch/currency reconciliation and cutover/rollback plan.
- [ ] Financial balances reconcile by branch, member and currency.
- [ ] No unresolved critical/high security, data-integrity or access-control defect remains.
- [ ] Support, incident, backup and restore runbooks are usable by an operator.

A limited pilot may continue under explicit risk acceptance, but it must not be described as fully production-hardened while these gates remain open.

## 11. Decisions that must remain explicit

These require an owner decision or verified local/legal input before the relevant feature is implemented:

- Tax jurisdiction, rates, effective dates, invoice tax wording and rounding.
- Member OTP channel/provider, cost, sender identity and support ownership.
- Staff MFA authenticator and recovery custody.
- Payroll jurisdiction, statutory deductions, overtime, leave and approvals.
- Inventory valuation method, negative-stock policy and cost-of-goods treatment.
- Payment gateway, settlement, refunds and chargeback handling.
- Offline access policy and device vendors/models.
- Data retention, health/fitness data consent and privacy requests.
- React migration timing relative to the current Admin acceptance.
- Revenue recognition policy: sale-time (current, `Dr 1100 / Cr 4000`) vs deferred revenue over the service period (CORE-FIN-001).
- AI provider(s), data sent to providers, retention and per-feature enablement (AI-SEC-001).
- Any integration with the separate SaaS control plane; this operational core remains independent unless a future explicit integration decision is approved.

## 12. Execution governance

- Plan and implement one coherent task/PR at a time.
- Reconcile all open PRs before starting overlapping work.
- Prefer small additive changes and backward-compatible contracts.
- Do not mix documentation, domain logic, schema migration and production infrastructure changes in one PR unless the task requires them and the risk is explicitly reviewed.
- Production database migrations, provider activation, secret changes, backup-plan changes and service configuration require explicit operational authorization.
- Update the feature catalog, domain map, integration matrix, database map, workflow catalog and backlog in the same PR whenever their corresponding truth changes.
- Never mark a planned module complete because its folder, schema or API skeleton exists.
- The current core may be improved or partly redesigned when a reconciliation proves an engineering need and the change is measurable, integrity-preserving and backward compatible; never only to make room for AI.

**Final target:** a reliable, recoverable daily operating core with a documented extension architecture. Future features should be attachable through owned modules and stable contracts, without rewriting the existing membership, finance, access, identity or branch foundations.


## 13. Product AI delivery track — staged, not a Phase 8 dependency

The full Product AI direction is approved as a strategic target, but AI delivery is a separate staged track and does not wait for device/offline work merely because the earlier roadmap grouped “advanced intelligence” in Phase 8.

**First use case:** read-only Management Assistant for authorized, aggregate subscription/report questions. It uses existing report/application services, never direct SQL, and does not require a general tool registry, write actions, conversation database or approval workflow.

**Prerequisites:** AUD-BASE-001 current-main reconciliation; CORE-SEC-001 branch/RBAC verification; AI-SEC-001 data/provider review; AI-USE-001 supported question set; AI-DATA-001 source mapping; AI-EVAL-001 baseline and acceptance dataset.

**Pilot gates (proposed targets, not measured):** ≥99% exact numeric agreement on the approved evaluation set; zero cross-branch disclosures; zero invented numeric values; source, branch, date range and currency shown for every numeric answer; material correction rate ≤2%; p95 latency ≤8 seconds for the defined workload; cost per successful answer measured and capped by an owner-approved budget before activation.

The first release is read-only and aggregate-only. CRM, finance-specific analysis, member-level personal data, action approvals and autonomous execution require separate use-case decisions. AI provider review, retention/deletion, redaction, kill switch, rate/cost limits and graceful degradation are release gates. AI failure must not affect core registration, subscription, payment, attendance or access flows.

See [AI-ARCHITECTURE-AND-GOVERNANCE-v1.0.md](AI-ARCHITECTURE-AND-GOVERNANCE-v1.0.md) and EPIC P in [EXECUTION-BACKLOG-v1.2.1.md](EXECUTION-BACKLOG-v1.2.1.md). This section is target planning only; no AI runtime capability is implemented by this plan.
