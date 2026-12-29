# ARIMAS GYM — Domain Relationship Map

> **Freshness notice — 29 December 2026:** The current audited source baseline is `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec`. The ownership and dependency map below is a dated snapshot; it has not been fully regenerated from every current module and Prisma relation on that SHA. Treat current code, schema and migrations as authoritative where this map differs, and record any future map refresh here rather than creating a competing domain map.


**Document ID:** DOC-003  
**Baseline:** `main @ 97ba122133febdca19592998ee1c40845be97ee8`  
**Depends on:** DOC-002 Master Feature Catalog  
**Scope:** Current operational code and database model only, with future domains clearly separated  
**Last reviewed:** 2026-12-13

> This is a source-aligned ownership and dependency map, not a claim that every planned domain already exists. Current model names are taken from `prisma/schema.prisma`; module ownership is taken from `src/domain.modules.ts`. SQL-only constraints and triggers remain defined in migrations.

## 1. Architectural boundaries

## 1.1 Current module registration — main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec

**Composition-root evidence:** `src/app.module.ts` blob `b4bd834acb86edf523972ed202013b1e8850fdd7`; core module definitions: `src/domain.modules.ts` blob `56e2af24d43e9953cd84a94902b22b3d08895933`. This list supersedes the older limited module inventory in §2 when describing current registration. Registration proves inclusion in the Nest application, not full feature acceptance or production enablement.

| Area | Registered modules | Primary source ownership |
|---|---|---|
| Identity and organization | AuthModule, OrgModule, RolesModule, BrandingModule | `src/auth/*`, `src/org/*`, `src/roles/*`, `src/branding/*` |
| Members and subscriptions | MembersModule, MemberAppModule, EnrollmentModule, MembershipPoliciesModule, SubscriptionsModule, MemberCareModule | `src/members/*`, `src/member-app/*`, `src/enrollment/*`, `src/membership-policies/*`, `src/subscriptions/*`, `src/member-care/*` |
| Finance and controls | FinanceModule, ExpensesModule, ReportsModule, AuditModule, ApprovalsModule, ImportsModule | `src/finance/*`, `src/reports/*`, `src/audit/*`, `src/approvals/*`, `src/imports/*` |
| Access and attendance | AttendanceModule, OutboxModule | `src/attendance/*`, `src/events/*` |
| Commerce and procurement | CatalogModule, PosModule, PurchasingModule | `src/catalog/*`, `src/pos/*`, `src/purchasing/*` |
| HR | EmployeeContractsModule, EmployeesModule, StaffTeamsModule, StaffShiftsModule, LeavesModule, PayrollModule, StaffScreensModule | `src/hr/*` |
| Services and communication | ServicesModule, NotificationsModule, WhatsappModule | `src/services/*`, `src/notifications/*`, `src/whatsapp/*` |
| UI configuration and experience | DashboardCustomizationModule, ScreenLayoutsModule | `src/dashboard-customization/*`, `src/screen-layouts/*` |

**Important composition detail:** `src/domain.modules.ts` is not the full module registry by itself. `src/app.module.ts` imports the additional modules listed above. Do not use the former as the sole inventory.

- One organization with multiple branches; no operational tenant model.
- Modular monolith: domain modules are deployed as one NestJS application and share one PostgreSQL database.
- Each module owns its domain writes. Cross-domain collaboration uses exported application services, not direct duplicate implementations.
- Finance owns the journal and all postings pass through `LedgerService`.
- Authentication and authorization are enforced in the backend. Branch scope is a domain constraint, not a frontend filter.
- PostgreSQL outbox/inbox persistence and worker lifecycle primitives exist; do not describe them as an active external event bus or supervised publisher without runtime evidence.
- POS, catalog/inventory, purchasing, expenses, HR, services/bookings, WhatsApp, notifications, approvals and configurable RBAC modules are registered in the current application composition root. The application remains a modular monolith; no microservice boundary or operational SaaS tenant layer is implied.
- Member and staff APIs exist, but native Flutter clients are not present in the audited repository tree.

## 2. Core module ownership snapshot

> The table below records the core module definitions from `src/domain.modules.ts`; it is not the complete current application module list. Use §1.1 for all modules registered by `AppModule`.

| Module | Controllers | Providers / services | Owns or coordinates | Explicit dependencies |
|---|---|---|---|---|
| AuthModule | AuthController | AuthService, token/session services, guards | User authentication, staff/member audiences, refresh-token lifecycle, session version, password policy | Prisma; permission/scope primitives |
| OrgModule | BranchesController, StaffController | OrgService | Branches, staff assignments, branch activation and staff administration | AuthModule |
| MembersModule | MembersController, LeadsController | MembersService, LeadsService | Member profile, home branch, CRM leads and follow-ups | FinanceModule for shared financial services |
| SubscriptionsModule | PlansController, SubscriptionsController | SubscriptionsService | Plans, plan-to-branch eligibility, subscription sale/renewal/freeze/unfreeze/cancel lifecycle | FinanceModule; entitlement/access contracts |
| MembershipPoliciesModule | MembershipPoliciesController | MembershipPoliciesService | Policy registry, draft identity/scope, immutable descriptive version snapshots | Auth permission/scope primitives; central AuditService; Branch relation |
| FinanceModule | CashSessionsController, PaymentsController, InvoicesController, PaymentAllocationsController | LedgerService, FinanceService, InvoicesService | Cash sessions, payments/refunds, invoice documents, credit notes, payment allocations and journal posting | Prisma; exported LedgerService and InvoicesService |
| AttendanceModule | AttendanceController | AttendanceService | Manual/QR check-in, access decisions, QR nonce/replay validation | FinanceModule for balance-related decision context |
| MemberAppModule | MemberAppController | MemberAppService, OTP sender adapter | Member OTP authentication, profile, QR and visit API | AuthModule, FinanceModule, AttendanceModule; OTP_SENDER provider |
| NotificationsModule | NotificationsController; MemberNotificationsController (PR #266) | NotificationsService; MemberNotificationsService; MemberSubscriptionSoldHandler (PR #266) | Existing staff live-computed alert center; proposed durable Member-owned inbox | OutboxModule; Auth audience guards; Prisma |
| ReportsModule | ReportsController, AuditLogsController | ReportsService | Summary, expiring subscriptions, debtors, trial balance, audit read surface | Prisma; ledger/reporting data |
| ImportsModule | ImportsController | ImportsService | CSV dry-run/import workflow | FinanceModule for required shared financial contracts; member domain integration |

**Composition root:** `src/app.module.ts` and `src/domain.modules.ts`. The module file is the authoritative current module wiring; this document does not create new runtime modules.

## 3. Current domain relationship map

```mermaid
flowchart TD
  Branch[Branch] --> StaffAssignment[StaffAssignment]
  User[User] --> StaffAssignment
  User --> RefreshToken[RefreshToken]
  User --> Member[Member identity link]
  User --> AuditLog[AuditLog actor]

  Branch --> Member[Member home branch]
  Branch --> PlanBranch[PlanBranch]
  Plan[Plan] --> PlanBranch
  Member --> Lead[Lead conversion relation]
  Branch --> Lead
  Lead --> LeadFollowUp[LeadFollowUp]

  Member --> Subscription[Subscription]
  Plan --> Subscription
  Branch --> Subscription
  Subscription --> SubscriptionFreeze[SubscriptionFreeze]

  Branch --> MembershipPolicy[MembershipPolicy]
  User --> MembershipPolicy[created by]
  MembershipPolicy --> MembershipPolicyVersion[MembershipPolicyVersion]
  User --> MembershipPolicyVersion[version author]

  Member --> Payment[Payment]
  Branch --> Payment
  CashSession[CashSession] --> Payment
  Member --> Invoice[Invoice]
  Branch --> Invoice
  Invoice --> InvoiceLine[InvoiceLine]
  Invoice --> CreditNote[CreditNote]
  CreditNote --> CreditNoteLine[CreditNoteLine]
  Payment --> PaymentAllocation[PaymentAllocation]
  Invoice --> PaymentAllocation

  LedgerAccount[LedgerAccount] --> JournalLine[JournalLine]
  JournalEntry[JournalEntry] --> JournalLine
  Branch --> JournalEntry
  Member --> JournalLine

  Member --> AccessDecision[AccessDecision]
  Branch --> AccessDecision
  AccessDecision --> UsedQrNonce[UsedQrNonce]

  OtpChallenge[OtpChallenge] -. member login challenge .-> User
  IdempotencyKey[IdempotencyKey] -. request replay protection .-> Services
```

The diagram is conceptual. Exact optionality, delete behavior, compound uniqueness, indexes and FK names must be read from the Prisma schema and SQL migrations before implementing a schema change.

## 4. Model ownership inventory

| Model | Owning domain | Purpose / important relationships |
|---|---|---|
| Branch | Organization | Operational branch, timezone, currency and active state |
| BranchCounter | Finance / Organization boundary | Per-branch sequence counters for receipt/document numbering |
| User | Identity | Login identity; optional link to Member; owns staff assignments, refresh tokens and audit actor relation |
| StaffAssignment | Identity & Organization | User role at a branch; null branch is reserved for organization-wide owner assignment |
| RefreshToken | Identity | Hashed refresh token, audience, family and revocation/rotation state |
| OtpChallenge | Member Identity | Hashed one-time code, expiry, attempts and consumption state |
| IdempotencyKey | Platform Infrastructure | Actor/key/request hash and replay response for retry-safe operations |
| Member | Members | Person record with home branch and optional User link |
| MemberNotification | Notifications (NOT-002) | Durable member inbox record; required `Member.id` FK; scalar source event identity; immutable content key and read timestamp |
| StaffNotificationRead / StaffNotificationPreference | Notifications | Existing staff live-alert read receipts and per-user receive overrides, keyed by authenticated `User.id` |
| Lead | CRM | Branch-scoped prospect and optional conversion to Member |
| LeadFollowUp | CRM | Follow-up history for a Lead |
| Plan | Membership Products | Subscription product, price, duration/session rules and policy |
| PlanBranch | Membership Products | Branch eligibility relation for a Plan |
| Subscription | Membership | Member's purchased plan, sold-at branch, period, state and remaining sessions |
| SubscriptionFreeze | Membership | Freeze interval/reason history for a Subscription |
| MembershipPolicy | Membership Policy | Policy identity, kind, organization/branch scope, lifecycle status and current version pointer |
| MembershipPolicyVersion | Membership Policy | Immutable descriptive JSON snapshot, schema version, author and version number |
| LedgerAccount | Finance | Chart-of-accounts identity and account type |
| JournalEntry | Finance | Immutable posted journal header, branch, currency and source |
| JournalLine | Finance | Debit/credit lines, account and optional member reference |
| CashSession | Finance | Cash drawer session and reconciliation lifecycle |
| Payment | Finance | Member payment/refund, method, branch, currency and receipt data |
| Invoice | Finance | Issued billing document and source/status |
| InvoiceLine | Finance | Immutable invoice line snapshot, description, quantity, amount and currency context |
| CreditNote | Finance | Credit document linked to an invoice or cancellation context |
| CreditNoteLine | Finance | Immutable credit line detail |
| PaymentAllocation | Finance | Applies payment credit to invoice; reversal is explicit, not silent overwrite |
| AccessDecision | Access & Attendance | Recorded allow/deny outcome, branch, member, reason and method |
| UsedQrNonce | Access & Attendance | One-time QR nonce/replay protection |
| AuditLog | Audit & Security | Append-only actor/action/entity metadata and request context |

## 5. Allowed dependency direction

1. **Auth → domain authorization:** domains consume authenticated staff/member context and permission helpers; they must not implement separate authentication.
2. **Organization → branch context:** branch identity, currency and timezone are sourced from Branch; other domains must not duplicate branch settings.
3. **Members → CRM and membership references:** Lead conversion uses the canonical MembersService path; no second member registry.
4. **Subscriptions → Finance:** subscription sale/cancel flows call exported invoice/ledger services inside the appropriate transaction boundary; they do not write journal rows independently.
5. **Attendance → Membership/Finance facts:** attendance calls the central entitlement/access decision and may read relevant balance facts; it must not infer subscription validity in the UI.
6. **Member App → existing domains:** MemberAppService is an API adapter over Auth, Finance and Attendance; it is not a second membership or ledger engine.
7. **Reports → read-only aggregation:** reporting reads authoritative domain records and must preserve branch, currency and date semantics; it must not post financial entries.
8. **Imports → canonical domain paths:** import validates and delegates to existing domain services; it must not bypass validation, audit or ledger rules.
9. **Audit → cross-cutting evidence:** sensitive services write audit within the same transaction as the business mutation; audit does not own or mutate business entities.
10. **Infrastructure → domain-neutral helpers:** pagination, dates, money, idempotency and request context must not own business state.
11. **Membership Policy → Identity / Organization / Audit:** policy registry uses the existing staff permission and branch-scope context, references Branch, and writes through central AuditService. It does not write Subscriptions, Members, Entitlements, Attendance or Finance tables. The Slice 1 registry is inert and descriptive-only.

## 6. Financial and access invariants across domains

- A payment, refund, allocation, invoice or credit note is not itself a journal posting API. Journal mutation goes through `LedgerService`.
- Amounts are Decimal/NUMERIC and every financial aggregate is grouped or filtered by currency. Unlike currencies are never added without an explicit FX contract.
- Invoice and credit-note documents preserve issued snapshots; corrections are represented by credit/reversal records rather than mutation of posted history.
- Payment allocations must be same-member and same-currency, bounded by available unapplied credit and invoice outstanding balance, and idempotent.
- A subscription is not equivalent to a payment. Subscription state, receivable balance and access entitlement remain separate.
- QR/manual access is decided server-side, recorded in AccessDecision and protected against nonce replay.
- A cross-branch action must prove the caller's branch scope and the resource's owning branch before reading or mutating it.
- Sensitive business mutations and their AuditLog row commit or roll back together.
- No planned booking, POS, stock, payroll or event workflow may bypass these invariants when added.

## 7. Future domains — intentionally not in current module graph

| Future domain | Planned responsibility | Depends on | Must not do |
|---|---|---|---|
| Scheduling | Resources, classes, availability, reservations and waitlists | Auth, Organization, Members, Subscriptions/Entitlements, Events | Duplicate member or entitlement rules |
| Training / PT | Trainer profiles, programs, sessions and progress | HR identity mapping, Scheduling, Members | Grant access or post payments directly |
| POS | Product catalog, cart, sale and returns | Finance, Inventory, Organization | Maintain a parallel ledger |
| Inventory | Stock movements, counts, transfers and valuation policy | POS, Procurement, Organization | Silent stock quantity overwrite |
| Procurement | Suppliers, purchase orders, receiving and supplier invoices | Inventory, Finance | Record supplier payment outside LedgerService |
| HR | Employee profile, shifts, leave, payroll | Identity, Organization, Finance | Conflate employee and member attendance |
| Events / Outbox | Versioned transactional domain events and delivery | Domain transaction owners | Emit an event before its DB transaction commits |
| Notifications | Existing staff live-computed alert center; NOT-002 Member-owned durable in-app inbox in draft PR #266 | Auth, domain sources, Outbox | Mix member/staff recipient ownership or treat delivery as proof of payment/access |
| Device Bridge | Verified device adapters and bounded offline synchronization | Access API, Events, Auth | Make offline device state authoritative |
| SaaS Control Plane | Future provisioning/billing/instance management | Explicit integration contracts | Add tenant ownership to this operational core |

### HR-02A — employee profile persistence (merged)

- `EmployeeProfile` owns the stable employee number and employee full name.
- Its optional, unique `userId` link associates one login account with at most one employee profile.
- Deleting a login account sets the link to null and preserves the employee profile.
- The profile remains independent of branch assignments, system roles and permissions.
- HR-02A is persistence only; it did not add an HR module, API, permissions or UI.

### HR-02B — employment periods and placements (proposed PR delta)

The `feat/hr-02b-employment-history` branch adds:
- `EmploymentPeriod`: a preserved employment spell belonging to one stable employee profile.
- `EmploymentPlacement`: a dated branch/title placement within one employment period.
- PostgreSQL exclusion constraints prevent overlapping employment periods per employee and overlapping primary placements per employee, including concurrent inserts.
- A composite foreign key guarantees that a placement's period belongs to the same employee profile.
- Database triggers keep placements inside their parent period, serialize child writes against period-boundary changes, and preserve historical rows (close once; no delete or rewriting identity).
- Secondary placements may overlap; primary placements may not.
- A transfer or title change is represented by closing the old placement and creating a new one.
- This is schema persistence only: no API, permissions, RBAC, UI, contracts, compensation, payroll or attendance is included.

## 8. Architecture decision and change control

- Keep the modular monolith until measured operational needs justify extracting a service.
- Introduce an outbox only with a documented event catalog, transactional semantics, idempotent consumers, retry/dead-letter policy and operator ownership.
- New module proposals must identify owned models, service contracts, dependencies, API consumers, UI consumers, permissions, tests and migration/rollback plan.
- Reject circular imports and cross-module writes to another domain's tables.
- Update this map whenever `src/domain.modules.ts`, model ownership or a cross-domain contract changes.
- Before a database change, verify both `prisma/schema.prisma` and SQL migration constraints/triggers; Prisma alone does not express every invariant.

## 9. Verification checklist

- [x] Current NestJS module wiring inspected.
- [x] Current Prisma model and enum inventory inspected.
- [x] Current vs future modules separated.
- [x] Finance and access invariants documented.
- [ ] Every model FK/cardinality/index/delete behavior transcribed from Prisma and SQL (DOC-005).
- [ ] Every domain-to-screen/API/permission edge traced (DOC-004 and DOC-007).
- [ ] Automated architecture dependency guard added if the codebase introduces stable module boundary metadata.

**Status:** current domain ownership and allowed dependency map documented; exhaustive database cardinality and full feature traceability remain separate acceptance tasks.


## HR-02D — employee API and access boundaries

- `EmployeeProfile` is the durable employee identity and may optionally link to one login `User`; the login remains the authentication identity.
- `EmploymentPeriod` represents one hiring spell. Rehire creates a new period after the prior period and its placements are closed.
- `EmploymentPlacement` represents a role at one branch. Branch-scoped reads include only placements in the caller's branch scope; write operations verify the requested branch on the server.
- Closing a placement or employment period is a one-way historical transition. A period can be closed only after every placement in that period is closed, and only when the caller can access every placement affected.
- HR employee and employment changes write audit records and identifier-only outbox events in the same database transaction.
- Contract approval is independent from submission: the submitting user cannot approve that version.
- PostgreSQL exclusion constraints prevent overlapping employment periods and overlapping primary placements; row locks serialize primary-placement checks. Placements may be backfilled into a closed period only when their dates remain within its recorded bounds; the database enforces those bounds.
- Payroll, contract document storage, and an employment approval lifecycle are not introduced by this slice.


### Notifications — shared engine with strict audience ownership (architecture decision)

- Notifications remain an in-process domain/module inside the modular monolith; do not extract a microservice for this slice.
- A single notification application engine may share templates, lifecycle, pagination, read-state mechanics and event-consumer infrastructure, but member and staff audiences are separate security domains. Every read, count, update, preference and administrative query must be audience-scoped and authorized independently.
- **Member ownership key:** `Member.id`. `User.id` is only the login/authentication identity when a member has a linked account; it is never substituted for the member notification owner.
- **Staff ownership key:** `User.id` for the staff login account. The current schema has no `Staff` model: staff identity and authorization are represented by `User` plus `StaffAssignment` rows. `StaffAssignment` is not a recipient identity because one user can have multiple role/branch assignments. `EmployeeProfile.id` is the durable HR employee record and is not the authenticated staff principal; its optional `userId` link may be absent or set null when the login is removed. Therefore staff notifications target an authenticated `User.id`, not `EmployeeProfile.id`.
- Reuse the existing `NotificationsModule` as the domain boundary, but keep audience-specific persistence and adapters separate: the staff center remains live-computed with `StaffNotificationRead` / `StaffNotificationPreference` keyed by `User.id`; NOT-002 uses durable `MemberNotification.memberId` FK to `Member.id`. Do not add a polymorphic `recipientType + recipientId` table or combine the two lifecycles.
- Do not add `tenantId`: this operational database represents one organization with multiple branches. An optional `branchId` is contextual metadata for branch-originated notifications, not a tenant boundary. Staff access must additionally enforce current `StaffAssignment` role and branch scope; a branch ID on a notification never grants access by itself.
- Member endpoints resolve the recipient from the authenticated member context and never accept a client-supplied member ID. Staff endpoints resolve the recipient from the authenticated staff user and enforce staff permissions and branch scope. No member token may access staff notifications and no staff token may access a member's private inbox. The existing staff live-computed center is not rewritten as a durable staff inbox in NOT-002.
- The event/outbox layer is shared infrastructure only. It does not make the member and staff inboxes one audience, and `ConsumerInbox` remains delivery/idempotency bookkeeping rather than a user-visible notification inbox.
- Do not add staff notification delivery, new staff APIs, or new external channels as an accidental consequence of this decision. Each audience's event catalog, permissions, UX and acceptance tests must be explicitly approved in its own slice.
