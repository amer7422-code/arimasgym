# ARIMAS GYM — Domain Relationship Map

**Document ID:** DOC-003  
**Baseline:** `main @ 343d243ffdad2051eae2ad86bf4ed2c4c273006f`  
**Depends on:** DOC-002 Master Feature Catalog  
**Scope:** Current operational code and database model only, with future domains clearly separated  
**Last reviewed:** 2026-12-07

> This is a source-aligned ownership and dependency map, not a claim that every planned domain already exists. Current model names are taken from `prisma/schema.prisma`; module ownership is taken from `src/domain.modules.ts`. SQL-only constraints and triggers remain defined in migrations.

## 1. Architectural boundaries

- One organization with multiple branches; no operational tenant model.
- Modular monolith: domain modules are deployed as one NestJS application and share one PostgreSQL database.
- Each module owns its domain writes. Cross-domain collaboration uses exported application services, not direct duplicate implementations.
- Finance owns the journal and all postings pass through `LedgerService`.
- Authentication and authorization are enforced in the backend. Branch scope is a domain constraint, not a frontend filter.
- No event bus, outbox, queue, microservice boundary, Flutter app, POS, scheduling or HR module is claimed in the current module graph.

## 2. Current module ownership

| Module | Controllers | Providers / services | Owns or coordinates | Explicit dependencies |
|---|---|---|---|---|
| AuthModule | AuthController | AuthService, token/session services, guards | User authentication, staff/member audiences, refresh-token lifecycle, session version, password policy, permission intersection by branch (PR #78) | Prisma; permission/scope primitives |
| OrgModule | BranchesController, StaffController | OrgService | Branches, staff assignments, branch activation and staff administration | AuthModule |
| MembersModule | MembersController, LeadsController | MembersService, LeadsService | Member profile, home branch, CRM leads and follow-ups | FinanceModule for shared financial services |
| SubscriptionsModule | PlansController, SubscriptionsController | SubscriptionsService | Plans, plan-to-branch eligibility, subscription sale/renewal/freeze/unfreeze/cancel lifecycle | FinanceModule; entitlement/access contracts |
| FinanceModule | CashSessionsController, PaymentsController, InvoicesController, PaymentAllocationsController | LedgerService, FinanceService, InvoicesService | Cash sessions, payments/refunds, invoice documents, credit notes, payment allocations and journal posting; posted payments and closed cash sessions are DB-protected (PR #74) | Prisma; exported LedgerService and InvoicesService |
| AttendanceModule | AttendanceController | AttendanceService | Manual/QR check-in, access decisions, QR nonce/replay validation | FinanceModule for balance-related decision context |
| MemberAppModule | MemberAppController | MemberAppService, OTP sender adapter | Member OTP authentication, profile, QR and visit API | AuthModule, FinanceModule, AttendanceModule; OTP_SENDER provider |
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
| Lead | CRM | Branch-scoped prospect and optional conversion to Member |
| LeadFollowUp | CRM | Follow-up history for a Lead |
| Plan | Membership Products | Subscription product, price, duration/session rules and policy |
| PlanBranch | Membership Products | Branch eligibility relation for a Plan |
| Subscription | Membership | Member's purchased plan, sold-at branch, period, state and remaining sessions |
| SubscriptionFreeze | Membership | Freeze interval/reason history for a Subscription |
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
| Product Catalog | Product/service identity, categories, SKU/barcode and branch price lists | Organization | Own stock quantities, POS sales or journal postings |
| Scheduling | Resources, availability, reservations, capacity and waitlists | Auth, Organization, Members, Entitlements | Duplicate member or entitlement rules; rely on client-only conflict checks |
| Classes | Class catalogue, sessions, bookings, waitlist and class attendance | Scheduling, Members, Entitlements | Treat a gym entry decision as class attendance |
| Training / PT | Trainer profile, programs, PT sessions, assessments and progress | Scheduling, Members, Entitlements; optional employee profile link | Require the full HR module before a trainer can be represented; grant access or post payments directly |
| Access / Visit Sessions | Explicit gym visit entry/exit sessions and occupancy policy | Attendance, Organization, device adapters later | Infer exit from an access decision or conflate visit with class attendance |
| Inventory | Stock locations, movements, reservations, counts and transfers | Product Catalog, Organization | Be coupled to POS UI; silently overwrite stock quantities |
| POS | Cart, sale, returns, receipts and sale history | Product Catalog, Inventory, Finance, Organization | Maintain a parallel ledger or make client-calculated prices authoritative |
| Procurement | Suppliers, purchase orders, receiving and returns | Product Catalog, Inventory, Organization; Finance LedgerService for postings | Record supplier settlement outside the central ledger |
| Expenses / Payables | Expense claims/approvals and supplier payable records | Finance LedgerService, Branch, Audit, Files; Procurement contracts where applicable | Mix supplier payable with member receivable or post journal rows directly |
| HR | Employee profile, employment, shifts, leave and employee attendance | Identity, Organization; Finance only for approved payroll | Conflate employee and member attendance |
| Events / Outbox | Versioned transactional domain events and delivery | Domain transaction owners | Emit an event before its DB transaction commits |
| Notifications | Templates, consent, provider delivery and retries | Outbox, member/staff identity, provider adapters | Treat delivery as proof of payment or access |
| Device Bridge | Verified device adapters and bounded offline synchronization | Access API, Auth, explicit sync contracts | Make offline device state authoritative |
| SaaS Control Plane | **Out of scope for this operational core**; separate repository/product | No dependency in this project | Add tenant ownership or shared operational tables here |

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
