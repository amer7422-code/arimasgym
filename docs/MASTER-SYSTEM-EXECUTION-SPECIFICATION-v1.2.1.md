# ARIMAS GYM — ULTIMATE MASTER SYSTEM & EXECUTION SPECIFICATION
## Version 1.2.1 — Canonical Integrated Engineering Constitution

**Status:** CURRENT CANONICAL PROJECT REFERENCE  
**Date:** 05 December 2026  
**Primary repository:** https://github.com/amer7422-code/arimasgym  
**Separate legacy SaaS repository:** https://github.com/amer7422-code/arimasgym-platform  
**Supersedes:** v1.0 (preserved as historical archive)

> This specification defines the target product and engineering rules. It does not assert that every capability is already implemented. Current implementation truth is maintained separately in `MAIN-RECONCILIATION-v1.2.1.md` and the task-level status in `EXECUTION-BACKLOG-v1.2.1.md`.

---

# PART 0 — AUTHORITY, SCOPE AND NON-NEGOTIABLE RULES

## 0.1 Authority
This is the canonical product, architecture, integration and system-behavior constitution for ARIMAS GYM. It owns product scope, domain boundaries, architecture and non-negotiable business rules. Engineering method, quality workflow, verification evidence and delivery governance are specified in the proposed EEP-001; until the owner explicitly adopts that standard, it is a proposal rather than an enforceable governance source. Mission-level agent permissions and operation-specific authorization follow the owner's latest explicit instructions and any currently adopted repository policy. `AGENTS.md` v2 is also proposed pending owner adoption. These companion documents must apply this constitution rather than redefine product behavior. Older plans remain historical or supporting references only where they do not conflict with this document. Any material architectural or product-rule exception requires an owner-approved Architecture Decision Record (ADR) and the corresponding update to this specification.

## 0.2 Product boundary
ARIMAS GYM is one organization with one owner and multiple branches. It is not a multi-tenant SaaS core. Do not add `tenant_id`, tenant isolation, tenant billing or SaaS control-plane assumptions to its operational schema.

The separate `arimasgym-platform` repository remains a future SaaS Control Plane. ARIMAS GYM remains the Operations Plane. Future integration must use explicit API contracts, events, identity mapping and a GymInstance boundary. Both systems must remain independently operable.

**SaaS strategy reconciliation note (2026-12-29):** The owner has stated a direction to complete the current ARIMAS GYM product first and plan a multi-tenant conversion before real SaaS use. This direction is not yet reconciled into an approved ADR and a superseding Master Specification. Until that formal reconciliation is completed, the present one-organization/multi-branch rule above remains the implementation constraint: do not add `tenant_id`, RLS, tenant provisioning or SaaS billing to this operational core. Record the ADR and update this section plus affected contracts before starting the conversion.

## 0.3 Non-negotiable engineering rules
- Backend is the authoritative source for business rules and sensitive decisions.
- Use a modular monolith unless measured operational needs justify service extraction.
- Reuse existing working modules; do not duplicate domains, APIs, ledgers, services or screens.
- Every production UI control must perform its advertised action or be visibly disabled with a reason.
- No fake success, fake loading, dead buttons, mock production data or hardcoded business metrics.
- No business rules in controllers, React components or Flutter clients.
- No UI-only authorization. Every protected operation is authorized in Backend.
- Enforce branch scope in every relevant read and write path.
- All financial postings pass through the single `LedgerService`.
- Posted ledger entries are immutable; correct by reversal/adjustment, never silent mutation.
- Money uses Decimal/NUMERIC, never binary floating-point.
- Never aggregate different currencies into one balance or total.
- Payment status, subscription status, entitlement status and access decision are separate concepts.
- Sensitive mutations require authorization, validation, idempotency where appropriate, audit and tests.
- Do not claim implementation, test, CI, deployment or production verification without evidence.

## 0.4 Execution safety
Repository edits are distinct from production deployment, production migrations, destructive data operations and financial actions. The latter require explicit operational safeguards and applicable approval. Never run destructive E2E suites against production.

---

# PART 1 — PRODUCT VISION

Build a coherent gym and fitness-club operations platform for multi-branch operation, covering members, staff, plans, subscriptions, access, attendance, finance, services, sales, inventory, customer relations, reporting and connected applications.

The product must be secure, auditable, Arabic RTL and English LTR capable, responsive, extensible and practical in environments with intermittent connectivity.

Success is measured by complete end-to-end business workflows, correct data and financial effects, enforceable permissions, reliable user experiences and reproducible verification—not by the number of screens or endpoints.

---

# PART 2 — PRODUCT SCOPE

## 2.1 Operational scope
Organization and branches; identity and staff; members and leads; plans and subscriptions; entitlements; access and attendance; bookings and classes; personal training; finance and ledger; payments and invoices; POS; inventory and procurement; HR; CRM and marketing; notifications; reports; audit; devices and offline synchronization; Admin Dashboard; Member App; Staff App.

## 2.2 Out of scope for the operational core
SaaS tenant administration, SaaS subscription billing, tenant provisioning and platform-wide SaaS invoices belong to `arimasgym-platform`, not this repository.

## 2.3 Phased delivery
EEP-001 v1.2 proposes a three-axis capability status model (engineering progress, owner decision and availability), with MISSING/PARTIAL as completeness indicators. Because EEP-001 remains unadopted, this taxonomy is a proposal until the owner approves it; do not treat it as an independently binding status contract. Until an owner-approved adoption is accompanied by a coordinated update to this specification, the feature-status vocabulary in Part 6 remains the current repository vocabulary. The verification levels L0–L5 defined below remain the canonical evidence-maturity scale. A capability may be implemented but not integrated, tested at L4 but not yet verified at L5, or verified but not enabled. Never promote a status without exact-artifact evidence.

---

# PART 3 — REPOSITORY GOVERNANCE

This part records repository-level invariants and source-control constraints. It is not a substitute for the owner's current mission-specific permission and verification instructions. `AGENTS.md` v2 and EEP-001 v1.2 describe proposed companion controls pending adoption; neither overrides the owner's explicit authorization boundary.

- Primary repository: `amer7422-code/arimasgym`.
- Stable reference branch: `main`.
- Preserve commit history and the v1.0 specification archive.
- Before writing: fetch current HEAD, inspect relevant files, review unmerged work and confirm the base tree.
- Use non-force, expected-SHA ref updates. Never overwrite a newer head.
- Keep commits focused and descriptive.
- Do not merge a PR merely because it is open or its branch CI passed.
- Reconcile PR base/head divergence before merging.
- No automatic deployment or production migration as a side effect of documentation or code work.
- Record significant decisions in `docs/adr/` (create the directory when first needed).

---

# PART 4 — SYSTEM ARCHITECTURE

Use a modular monolith with explicit domain boundaries. Current stack baseline is NestJS/TypeScript, Prisma, PostgreSQL and Node 22 as pinned by the repository. The current employee UI source is `frontend/` (React + TypeScript + Vite + Tailwind CSS v4); its build output is served from `admin-v2/` at `/admin/`. Earlier Vanilla JS/HTML/CSS descriptions are historical and must not be used as the current source baseline. Source/build presence does not prove production deployment or availability. Flutter applications remain future deliverables unless verified otherwise.

Backend layers:
1. Transport/controller.
2. Authentication and authorization guards.
3. DTO validation and request context.
4. Application services.
5. Domain rules/services.
6. Repository/Prisma data access.
7. Database transaction and constraints.
8. Integration adapters and event publication.
9. Audit and observability.

Controllers orchestrate transport only. Domain rules must not be copied into multiple clients.

Use Redis, BullMQ, microservices or additional infrastructure only after a documented need, operational cost and failure model are established.

---

# PART 5 — DOMAIN ARCHITECTURE

Domains and ownership:
- Organization/Branch: branch identity, settings, timezone, currency and status.
- Identity/Auth: users, credentials, sessions, token audiences.
- Authorization: roles, permissions, branch assignments and policy checks.
- Members/CRM: member profiles, leads and follow-ups.
- Membership: plans, subscriptions, freezes, cancellations and renewals.
- Entitlements: purchased rights and policy evaluation.
- Access/Attendance: access decisions, QR verification and attendance records.
- Scheduling: class calendars, capacity, reservations, trainers and resources.
- Finance: ledger, payments, cash sessions, invoices, credit notes and allocations.
- POS/Inventory/Procurement: catalog, stock movement, purchase and sale workflows.
- HR: staff lifecycle, shifts, leave and payroll integration.
- Notifications: templates, preferences, delivery and retries.
- Reporting: authorized, currency-safe projections.
- Audit: append-only trace of sensitive actions.
- Devices/Sync: adapters, offline queues and synchronization.
- Integrations: versioned external contracts.

Each domain must state its owner, entities, invariants, public service/API, permissions, events, dependencies and tests. Cross-domain writes must use an explicit application service/contract; no arbitrary table writes.

---

# PART 6 — FEATURE SPECIFICATION STANDARD

Every feature has a stable Feature ID and a specification containing:
1. Purpose and business outcome.
2. Actors and roles.
3. User scenarios and alternate/failure scenarios.
4. Preconditions and state transitions.
5. Inputs, validation and business invariants.
6. Entities, fields, relationships and indexes.
7. Backend module and service ownership.
8. API operations and request/response contracts.
9. Permission and branch scope.
10. Dashboard, Member App and Staff App screens/actions.
11. Events, notifications and audit.
12. Financial, entitlement, inventory or operational side effects.
13. Loading, empty, success, error, conflict and offline behavior.
14. Unit, integration, E2E and UI tests.
15. Acceptance criteria and evidence.

Trace each requirement as:
Requirement → Feature → Domain → Database → Service → API → Event → UI Action → Permission → Test → Acceptance.

Current feature-spec status vocabulary: PLANNED, MISSING, PARTIAL, IMPLEMENTED, INTEGRATED, TESTED, VERIFIED, BLOCKED, NOT APPLICABLE. VERIFIED requires evidence at all applicable layers. These labels remain the current vocabulary while EEP-001's three-axis model is unadopted. Adoption of that model requires an explicit owner decision and a coordinated update to this section and dependent catalogs; do not silently translate or mix the two models.

---

# PART 7 — DATABASE ARCHITECTURE

PostgreSQL is the source of truth. Prisma schema and SQL migrations must agree. Use foreign keys, unique/check constraints, appropriate indexes and transactions. Define lifecycle, ownership, deletion/retention and concurrency rules for each entity.

Financial values use PostgreSQL NUMERIC and Prisma Decimal, serialized as decimal strings at API boundaries. Never use float/double for money. Use explicit timezone-aware timestamps and branch-local date policies.

Do not create a schema migration until its compatibility, data migration, rollback/recovery and test plan are reviewed. Production migration is a separate controlled operation.

Maintain an ERD and a database relationship catalog. Document constraints implemented in SQL triggers because Prisma cannot express them.

---

# PART 8 — IDENTITY, AUTHENTICATION AND RBAC

Separate User Identity, Member Profile, Staff Profile, credentials, sessions and staff assignments.

Authentication must enforce token audience separation, expiry, refresh rotation/revocation, password policy, throttling and secure secret storage. Member OTP remains dependent on a configured delivery provider; an API stub or disabled sender is not a working production OTP channel.

Authorization must be enforced server-side for every operation. Check both permission and branch scope on reads and writes. Out-of-scope identifiers should not leak data. UI hiding is only a usability layer.

Maintain a Role × Permission × Branch Scope matrix. Distinguish read, create, update, approve, refund, export and administrative privileges. High-risk operations may require elevated approval.

---

# PART 9 — BRANCH MANAGEMENT

A branch owns its code, name, timezone, currency, contact/address, active state, schedules, operational settings and relevant financial/device configuration.

A staff member may be assigned to one or more branches or an explicitly authorized all-branch scope. A member has a home branch and may have plan-defined access to selected branches or all branches. Home-branch ownership is not equivalent to cross-branch access.

Every branch-scoped endpoint must validate the requested branch against the authenticated staff context. Reports and exports must use the same scope.

---

# PART 10 — MEMBERSHIP ENGINE

Member profile, member status, plan, subscription, payment and entitlement are separate models.

Member lifecycle must be explicit. Member operations include registration, search, profile update, transfer, history, statement and controlled archive.

Subscription operations include sale, renewal, freeze, unfreeze, cancellation and history. Define date calculations, session consumption, freeze limits, pricing snapshots, branch access and concurrent updates.

Do not infer subscription renewal semantics from a generic create endpoint. Use a single authoritative domain operation and document its exact state transition and financial behavior.

---

# PART 11 — ENTITLEMENTS, ACCESS AND ATTENDANCE

A central entitlement/access decision service evaluates member identity, status, active subscription, date, sessions, branch permissions, service entitlement and applicable policy.

Record every allowed and denied access attempt with reason, branch, time, member, subscription, method, actor/device and correlation/audit context.

QR must be signed, short-lived (target about 30 seconds subject to ADR), nonce-protected and replay-resistant. Existing 60-second behavior must not be changed without a tested decision and migration of client assumptions.

Access decision and attendance record must be conceptually distinguishable as the product expands to check-out, class attendance and other attendance types.

Manual override requires permission, reason and audit.

---

# PART 12 — BOOKING AND SCHEDULING

A shared scheduling engine serves group classes, personal training, trainer availability, rooms/resources and other bookable services.

Model capacity, time zone, recurrence, conflict detection, reservation holds, confirmation, cancellation windows, waitlists, no-show and attendance. Prevent double booking with database-safe concurrency control.

Member and Staff clients consume the same booking rules through Backend APIs.

---

# PART 13 — TRAINING AND SERVICES

Support trainer profiles, qualifications, service catalog, personal-training sessions, assessments, training plans, exercise library and progress history.

A service/session must connect member, trainer, branch, schedule, entitlement or purchase, attendance, price/payment where applicable, notes and audit.

AI suggestions must not be represented as clinical or medical decisions.

---

# PART 14 — FINANCIAL CORE

## 14.1 Single ledger
`LedgerService` is the only writer of journal entries and journal lines. No parallel member balance, cash ledger or POS ledger is permitted.

## 14.2 Double entry and immutability
Each posted journal entry balances Debit and Credit in the same currency. Posted entries, audit records and access-decision records are append-only where defined by database constraints. Corrections use reversal/adjustment entries with references to originals.

## 14.3 Multi-currency
Every monetary record and ledger entry carries a currency. Balances and reports group by currency. Never add USD and SDG together. Currency conversion requires an explicit rate, source, timestamp, direction and auditable conversion record.

## 14.4 Transactions and idempotency
Payment, refund, subscription sale and any operation that posts money must be atomic and idempotent. Concurrent requests must not double-post, over-allocate or over-refund.

## 14.5 Reconciliation
The member subledger, invoice balances, payments, allocations and general ledger must reconcile per member and currency. Reports must disclose calculation basis.

---

# PART 15 — PAYMENTS, INVOICING AND POS

Payments represent money received or refunded. Invoices represent amounts billed. Allocations connect payments to invoices. Journal entries represent accounting impact. These are separate facts.

Invoices and credit notes are immutable after issue. Corrections use credit notes and financial reversals. Payment allocations must be same member and currency, and cannot exceed available payment or invoice balance. Enforce concurrency with appropriate row locks/constraints.

Tax is disabled/zero for the current agreed design, but the schema and calculation design should permit future tax activation by effective date. Do not silently apply tax.

POS sales must coordinate product availability, pricing, discounts, payment, receipt/invoice, stock movement and ledger posting in one consistent workflow.

---

# PART 16 — INVENTORY AND PROCUREMENT

Product catalog, categories, SKU/barcode, units, locations, stock balances, movements, adjustments, counts, transfers, suppliers, purchase orders, receiving and supplier invoices.

Stock quantity must be derived from auditable movements or protected by a controlled transactional balance model. Never silently overwrite stock quantities. POS and procurement must integrate with stock and finance.

---

# PART 17 — HR AND OPERATIONS

Staff profiles, employment state, branch assignments, roles, shifts, employee attendance, leave, tasks, maintenance, incidents and handover.

Payroll requires an approved payroll period and payment workflow. Payroll disbursement must use the central financial posting service. Member attendance, employee attendance and class attendance must not be conflated.

---

# PART 18 — CRM AND MARKETING

Leads, sources, follow-ups, conversion, configurable sales stages, customer segments, referrals, campaigns, promotions and discount codes.

Promotions require validity, eligibility, usage limits, permission and audit. Backend computes the final price and validates discount stacking.

---

# PART 19 — NOTIFICATIONS AND AUTOMATION

Support in-app, push, email, SMS and approved external providers. Notification templates, user preferences, delivery status, provider errors and retry history must be traceable.

Events include subscription created/expiring, payment confirmed/failed, booking confirmed/cancelled, attendance recorded, invoice issued, refund processed and low stock.

Use a transactional outbox where reliable publication is required. Consumers must be idempotent. A notification is not proof that the underlying business transaction succeeded.

---

# PART 20 — REPORTING AND ANALYTICS

Reports include member, subscription, attendance, access, revenue, expenses, payments, refunds, invoices, branch performance, trainer, POS, stock and HR.

Each report defines source, calculation, timezone, date range, branch scope, currency grouping, filters, permissions and freshness. No hardcoded production statistics. Exports must use the same authorized filters and calculations as the screen.

---

# PART 21 — UI/UX DESIGN SYSTEM

Current employee UI source is `frontend/` (React + TypeScript + Vite + Tailwind CSS v4), with built output served from `admin-v2/` at `/admin/`. Do not describe the older `admin/` Vanilla JS/HTML/CSS UI as the current source. Verify exact branch/SHA and deployment evidence before claiming that a given build is live.

Create reusable design tokens and components for typography, color, spacing, buttons, forms, tables, cards, dialogs, drawers, tabs, menus, feedback and responsive layouts. Support Arabic RTL and English LTR. Visual effects must not compromise accessibility, readability or performance.

---

# PART 22 — ADMIN DASHBOARD

The dashboard must cover reception/access, members, leads, plans, subscriptions, cash sessions, payments, invoices, refunds, bookings, classes, trainers, POS, products, inventory, staff, HR, CRM, notifications, reports, branches, settings, permissions and audit as each capability is delivered.

For every screen document Screen ID, route, roles, permissions, branch context, data sources, APIs, filters, table columns, actions, forms, validation, empty/loading/error states and tests.

Every action must be real. A button must call the correct API, handle errors, refresh state from the server and provide accurate feedback. Bulk actions and exports require explicit permission and audit where sensitive.

---

# PART 23 — MEMBER APPLICATION

A future Flutter app must provide secure member login, profile, membership, subscription, dynamic QR, access/attendance history, booking, classes, personal training, payment/invoice history, notifications, offers and support.

The app is a client, not the source of truth. It must not make access decisions, invent payment success or bypass booking capacity. Define offline behavior explicitly. Do not claim the Member App is delivered while only `/member/*` APIs exist.

---

# PART 24 — STAFF APPLICATION

A future staff app may provide login, branch context, member lookup, access/check-in, subscription lookup, bookings, class attendance, trainer schedule, tasks and notifications according to role.

The existing web Admin UI is not equivalent to a Flutter Staff App. Enforce branch scope and permissions in Backend.

---

# PART 25 — API AND INTEGRATION CONTRACTS

## 25.1 API completeness
A route/controller alone is not a completed API. Trace:
Client Action → HTTP Request → Authentication → Permission → Branch Scope → DTO Validation → Application Service → Domain Invariants → Transaction → Database/ledger effects → Event/outbox → Audit → Response → UI refresh.

## 25.2 API contract fields
Each endpoint must document API ID, domain, method, route, purpose, auth, permissions, branch scope, path/query/header parameters, request schema, validation, business rules, success schema, error schema/status codes, idempotency, transaction, database effects, financial effects, events, audit, rate limits, consumers and tests.

## 25.3 HTTP and versioning
Use correct HTTP semantics and status codes. Do not mutate through GET. Define pagination, filtering, sorting, error format, versioning and backward compatibility. Generate and validate OpenAPI/Swagger from actual implementation. Do not create duplicate endpoints for the same business operation.

## 25.4 Error contract
Use stable machine-readable error codes and safe user-facing messages. Distinguish validation, authentication, authorization, not-found, conflict, rate-limit, provider and internal failures.

---

# PART 26 — EVENTS AND SYNCHRONIZATION

Maintain an Event Catalog with Event ID/name, producer, consumers, payload schema/version, trigger, delivery guarantee, retries, idempotency and data classification.

Define source of truth, sync direction, conflict policy, versioning, replay and recovery for every synchronized entity. Do not use asynchronous events to pretend a critical synchronous transaction has committed.

---

# PART 27 — DEVICES AND OFFLINE

Potential integrations include ZKTeco, RFID, QR scanners, barcode readers, turnstiles, access controllers and ESC/POS printers. Verify each device model and protocol; never assume universal compatibility.

A future GymBridge-Agent may use Node.js and SQLite with device adapters, secure authentication, local queues, retry, health monitoring and sync. Offline access must have bounded validity, replay protection, local audit and reconciliation. No unlimited offline access grants.

---

# PART 28 — AI AND ADVANCED FEATURES

Potential AI capabilities: reporting assistant, retention insights, renewal risk, campaign suggestions, inventory insights and internal natural-language search.

AI may not independently post or alter ledger entries, issue refunds, change prices, grant access, modify permissions, alter sensitive records or make clinical decisions. High-impact actions require authorized human approval, audit and deterministic backend validation.

---

# PART 29 — SECURITY, TESTING, DEVOPS AND OPERATIONS

Security covers authentication, authorization, branch isolation, validation, rate limits, session/token handling, secrets, injection, XSS/CSRF where applicable, CORS, file uploads, encryption, privacy, audit and dependencies.

Testing layers:
- Unit: domain invariants, money, state transitions and validation.
- Integration: Prisma, PostgreSQL, constraints, transactions, ledger and permissions.
- E2E: real workflows and negative/duplicate/concurrent cases.
- UI: controls, forms, filters, navigation, authorization and error states.
- Mobile: authentication, QR, booking, payments, sync and session recovery.

CI must validate Prisma, migrations on a clean database, schema/migration drift, tenant absence, lint, typecheck, build, unit and E2E tests. Add UI/mobile suites when those applications exist.

Operations require structured logs, request/correlation IDs, error tracking, health checks, metrics, alerting, backup and tested restore. A green build is not production readiness.

---

# PART 30 — DOCUMENTATION, ROADMAP AND ACCEPTANCE GATES

Maintain these 12 living documents:
1. `MASTER-FEATURE-CATALOG.md`
2. `DOMAIN-RELATIONSHIP-MAP.md`
3. `SYSTEM-INTEGRATION-MATRIX.md`
4. `DATABASE-RELATIONSHIP-MAP.md`
5. `API-CONTRACT-CATALOG.md`
6. `EVENT-CATALOG.md`
7. `DASHBOARD-SCREEN-MAP.md`
8. `MEMBER-APP-SCREEN-MAP.md`
9. `STAFF-APP-SCREEN-MAP.md`
10. `RBAC-PERMISSION-MATRIX.md`
11. `END-TO-END-WORKFLOWS.md`
12. `REQUIREMENTS-TRACEABILITY.md`

**Documentation freshness rule (29 December 2026):** the current recorded audit baseline is `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec`. Current audit deltas are recorded in MAIN Reconciliation, Execution Backlog and Requirements Traceability. A newer document date or audit notice does not refresh every row in the 12 catalogs; each map must identify its own inspected SHA and evidence before being used as current implementation, acceptance or production truth. Preserve one canonical owner per map and link between maps rather than copying their definitions.

These are the product/domain registers; this list is not an exhaustive repository documentation index. Repository operating permissions, engineering method, harness design, per-mission handoff and cross-branch change context are separately defined by `AGENTS.md`, EEP-001, `docs/HARNESS-ENGINEERING-ARCHITECTURE.md`, `docs/AGENT-CONTEXT-HANDOFF.md` and `docs/DEVELOPMENT-CONTEXT-REGISTRY.md`. The change registry indexes material changes and links to these canonical product/domain registers; it does not redefine product requirements, feature status, API contracts, permissions, events or verification levels. Do not duplicate governance rules in the domain registers.

Execution phases:
- Phase 0: read-only repository audit.
- Phase 1: product/domain blueprint and feature catalog.
- Phase 2: database, finance and security foundations.
- Phase 3: API contracts and backend completion.
- Phase 4: Admin Dashboard completion/migration.
- Phase 5: Member App.
- Phase 6: Staff App.
- Phase 7: business operations (invoices, POS, inventory, scheduling, HR, CRM).
- Phase 8: devices, events, notifications and offline.
- Phase 9: hardening, backup/restore, performance and production readiness.

Each phase has deliverables, dependencies, tests, evidence and a gate. Do not start a dependent phase before its gate is satisfied, except explicitly parallelized work with documented interfaces and mocks.

## Verification levels

These are the canonical product/feature verification levels. EEP-001 may define required engineering practices and evidence for reaching a level, but must not introduce a competing level system. Running checks remains subject to the separate authorization rules in `AGENTS.md`.

- L0 DOCUMENTED.
- L1 UI PRESENT.
- L2 API PRESENT.
- L3 INTEGRATED.
- L4 TESTED.
- L5 VERIFIED.

Critical capabilities are complete only at L5.

## Final acceptance
All requirements are traceable; all critical workflows are E2E tested; financial and multi-currency invariants reconcile; branch authorization is proven; UI controls work; no critical dead controls or fake data remain; CI is green; backups and restore are proven; no unresolved P0 security/financial defects remain; and production readiness is evidenced.

---

# FINAL ENGINEERING DIRECTIVE

Act as the combined product, architecture, backend, frontend, mobile, database, finance, security, QA and DevOps engineering team.

First inspect the current repository and all existing work. Classify every requirement against actual code and tests. Reuse working capabilities. Reconcile open PRs before implementing overlapping work. Do not duplicate an existing feature merely because it is absent from a new document.

For each task, state:
- Task ID and priority.
- Business outcome.
- Dependencies.
- Existing implementation and reuse plan.
- Files/modules to inspect or change.
- Database/API/UI/Event/Permission impacts.
- Tests and acceptance criteria.
- Risks and rollback considerations.
- Evidence required to close.

Never report success without evidence. Never deploy, migrate production or perform destructive operations merely because a development task is complete.

**The governing principle: every feature must work end-to-end, every action must execute its real business operation, every integration must be verified, and every critical result must be supported by evidence.**

**END — ARIMAS GYM MASTER SPECIFICATION v1.2.1**
