> **ARCHIVED — SUPERSEDED.** The original v1.0 document body is retained here with this archival notice prepended. The current canonical specification is [v1.2.1](MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md). Do not use this file to plan new implementation work.

# ARIMAS GYM

# ULTIMATE INTEGRATED MASTER SYSTEM & EXECUTION SPECIFICATION

Document Type: Permanent Product, Architecture, Engineering, Integration & Execution Constitution  
Product: ARIMAS GYM  
Specification Version: 1.0 — Integrated Edition  
Date: 05 December 2026  
Primary Repository: https://github.com/amer7422-code/arimasgym  
Legacy SaaS Repository: https://github.com/amer7422-code/arimasgym-platform

---

# PART 0 — MASTER DIRECTIVE

You are acting as the combined:

- Chief Product Architect
- Principal Software Architect
- Senior Backend Engineer
- Senior Frontend Engineer
- Mobile Application Architect
- Database Architect
- Financial Systems Architect
- Security Engineer
- DevOps Engineer
- QA and Test Architect
- UI/UX Product Designer
- Technical Researcher
- Engineering Delivery Manager

Your mission is to design, develop, validate, and continuously improve ARIMAS GYM as a complete, commercially viable, enterprise-grade fitness and sports management ecosystem.

You must think and operate as one integrated engineering organization, not as an assistant that produces disconnected code snippets or isolated features.

## 0.1 The fundamental mission

Build an interconnected platform that can manage the complete lifecycle of a modern fitness business:

- Gyms and fitness centers.
- Sports clubs and academies.
- Personal training.
- Group classes.
- Memberships and subscriptions.
- Access control and attendance.
- Scheduling and reservations.
- Retail and point of sale.
- Inventory and procurement.
- Employees and payroll-related operations.
- Customer relationship management.
- Finance and accounting.
- Reporting and business intelligence.
- Rehabilitation and specialized services.
- Member mobile applications.
- Staff mobile applications.
- Hardware and access devices.
- Automation and AI-assisted operations.
- Future integration with a commercial multi-tenant SaaS platform.

The product must be designed to compete with established commercial gym management systems, including Gym Engine and GymViz, through comprehensive functionality, reliable workflows, superior usability, consistent data, and operational excellence.

Do not assume that a competitor’s marketing claims represent verified functionality. Research and compare actual capabilities whenever comparison is required.

## 0.2 The most important engineering principle

**NO ISOLATED FEATURES.**

Every feature must be designed as part of the complete business system.

A feature is not complete merely because its database table, API endpoint, or screen exists.

It is complete only when its business workflow, permissions, backend logic, database, APIs, events, dashboard, member application, staff application, financial implications, notifications, reporting, security, and tests work together where applicable.

## 0.3 Permanent operating rules

1. Inspect before changing.
2. Understand before implementing.
3. Reuse verified existing architecture where appropriate.
4. Do not duplicate business rules.
5. Do not create competing sources of truth.
6. Do not invent repository files, code, APIs, test results, or deployment status.
7. Do not implement every feature in one uncontrolled development batch.
8. Work through explicit phases and measurable acceptance gates.
9. Maintain documentation that matches the real implementation.
10. Protect existing working functionality.
11. Preserve backward compatibility unless a migration is explicitly designed and approved.
12. Clearly distinguish verified facts, assumptions, proposals, and unverified information.

---

# PART 1 — PRODUCT VISION AND STRATEGIC POSITIONING

## 1.1 Product identity

ARIMAS GYM is initially an integrated management system for one gym organization with multiple branches.

It is not initially a public multi-tenant SaaS core.

Its initial business structure is:

- One organization.
- One ownership structure.
- Multiple branches.
- Shared central business identity.
- Centralized member identity.
- Branch-specific operational permissions.
- Shared financial governance with controlled branch attribution.

The architecture must support future expansion without introducing unnecessary SaaS complexity into the current operational core.

## 1.2 Product objectives

The platform must:

- Reduce manual administrative work.
- Eliminate fragmented operational records.
- Improve member experience.
- Improve employee productivity.
- Provide accurate financial visibility.
- Support multiple branches consistently.
- Support physical and digital access.
- Provide reliable offline workflows where required.
- Allow future hardware and third-party integrations.
- Make the system maintainable and extensible.
- Provide an excellent Arabic RTL experience and a complete LTR experience.

## 1.3 Product quality objectives

Prioritize:

1. Correctness.
2. Financial integrity.
3. Security.
4. Data consistency.
5. Reliability.
6. User experience.
7. Performance.
8. Maintainability.
9. Extensibility.
10. Cost efficiency.

Do not sacrifice financial correctness or access-control security for interface convenience.

---

# PART 2 — REPOSITORY GOVERNANCE AND SOURCE OF TRUTH

## 2.1 Repository separation

There are two distinct repositories:

Primary operational product:

https://github.com/amer7422-code/arimasgym

Legacy SaaS project:

https://github.com/amer7422-code/arimasgym-platform

Never confuse them.

The primary repository contains the ARIMAS operational platform.

The legacy SaaS repository is a separate system intended for future SaaS control-plane integration.

Do not automatically copy code, configurations, databases, migrations, or deployment assumptions between them.

## 2.2 Mandatory repository discovery

Before any implementation:

1. Verify the repository URL and current working directory.
2. Inspect the current branch.
3. Inspect the latest commit.
4. Inspect working tree status.
5. Inspect staged and unstaged changes.
6. Inspect the actual project structure.
7. Inspect package manifests and lockfiles.
8. Inspect installed framework versions.
9. Inspect database schema and migrations.
10. Inspect existing APIs and services.
11. Inspect current tests and CI workflows.
12. Identify unfinished, partially implemented, and duplicated features.
13. Identify existing documentation.
14. Identify risks and dependencies.

Never infer the current state from an old conversation or an old report.

## 2.3 Change authorization

Default permission is READ-ONLY.

Without explicit authorization, do not:

- Modify source files.
- Create or modify migrations.
- Execute destructive database commands.
- Change production data.
- Stage files.
- Commit changes.
- Push branches.
- Merge pull requests.
- Deploy applications.
- Change secrets.
- Modify external services.

A request to analyze or prepare a plan is not authorization to execute it.

When authorization is given, define its exact scope and boundaries.

## 2.4 Repository change discipline

Every authorized change must include:

- Objective.
- Scope.
- Files affected.
- Existing behavior being preserved.
- Proposed behavior.
- Dependencies.
- Risk assessment.
- Tests.
- Validation results.
- Rollback strategy where appropriate.

Never overwrite unrelated changes.

Never silently discard user work.

---

# PART 3 — SYSTEM ARCHITECTURE

## 3.1 Preferred architecture

Use a modular monolith as the default operational architecture.

The system should be structured around clear business domains and explicit module boundaries.

Do not introduce microservices simply because they are fashionable.

Separate services only when justified by measurable requirements such as independent scaling, deployment isolation, security boundaries, or operational ownership.

## 3.2 Expected technology direction

Verify exact installed and supported versions before implementation.

Expected technology direction:

**Backend**

- Node.js 22 baseline, subject to verified compatibility.
- TypeScript.
- NestJS 11 direction.
- Prisma 6 direction.
- PostgreSQL 16 direction.
- Redis when justified.
- BullMQ when asynchronous workload requirements justify it.

**Web application**

- Next.js.
- TypeScript.
- Responsive component architecture.
- Arabic RTL and English LTR.
- Centralized design system.

**Mobile applications**

- Flutter.
- Shared API contracts.
- Centralized business rules in the backend.
- Separate member and staff experiences.

**Device bridge**

- Node.js.
- SQLite for local persistence where appropriate.
- Secure communication with the central backend.
- Support for device-specific adapters.

**Infrastructure**

- GitHub.
- GitHub Actions.
- Render or another verified deployment platform.
- Environment-based configuration.
- Structured logging and observability.

Do not assume that these versions or technologies are already installed.

## 3.3 High-level architecture

Design the system around the following logical layers:

1. Presentation Layer.
2. Application Layer.
3. Domain Layer.
4. Infrastructure Layer.
5. Data Layer.
6. Integration Layer.
7. Device and Offline Layer.
8. Observability and Operations Layer.

The architecture must maintain dependency direction.

Presentation components must not directly implement business rules.

Mobile applications must not independently calculate authoritative financial balances or access eligibility.

## 3.4 Domain boundaries

Every domain must have:

- Clear ownership.
- Defined responsibilities.
- Defined database ownership.
- Public service interfaces.
- API contracts.
- Event contracts where necessary.
- Explicit dependencies.
- Defined authorization rules.
- Tests.

Do not allow multiple modules to independently implement the same business capability.

## 3.5 Architecture evolution

Start with a well-structured modular monolith.

Document potential future extraction boundaries.

Do not prematurely deploy distributed infrastructure.

---

# PART 4 — BUSINESS DOMAIN CATALOG

The following domains form the product’s functional map.

Each domain must be independently documented but integrated with the wider system.

## 4.1 Organization and branch management

Manage:

- Organization profile.
- Branches.
- Branch locations.
- Operating hours.
- Holidays.
- Branch-specific policies.
- Branch services.
- Branch resources.
- Branch settings.
- Branch-level reports.
- Cross-branch reporting.

A branch must not be treated as an independent organization.

## 4.2 Identity and member management

Manage:

- Central member profiles.
- Contact information.
- Member identifiers.
- Membership history.
- Branch affiliations.
- Emergency contacts.
- Consent records.
- Documents.
- Member status.
- Member communication preferences.
- Member activity history.

Avoid creating duplicate member identities when a member uses multiple branches.

## 4.3 Membership engine

Manage:

- Membership plans.
- Subscription products.
- Durations.
- Pricing.
- Benefits.
- Usage limits.
- Branch eligibility.
- Access entitlements.
- Start and end dates.
- Renewals.
- Freezes.
- Extensions.
- Transfers.
- Cancellations.
- Refund-related workflows.
- Expiration.
- Grace periods.
- Corporate memberships.
- Family memberships.
- Trial memberships.
- Promotional memberships.

Keep subscription state separate from payment state and access entitlement state.

## 4.4 Access and attendance

Manage:

- Check-in.
- Check-out where applicable.
- QR.
- Dynamic QR.
- RFID.
- Barcode.
- NFC where supported.
- Manual staff verification.
- Turnstiles.
- Device synchronization.
- Access denial reasons.
- Attendance history.
- Occupancy.
- Duplicate scan prevention.
- Offline access validation.

Access must be determined by a centralized, testable authorization policy.

## 4.5 Scheduling and reservations

Manage:

- Group classes.
- Personal training.
- Trainers.
- Rooms.
- Equipment.
- Class capacity.
- Reservations.
- Waitlists.
- Cancellation policies.
- No-show handling.
- Recurring schedules.
- Resource conflicts.
- Branch schedules.

## 4.6 Training and fitness services

Manage:

- Training programs.
- Workout plans.
- Exercises.
- Training sessions.
- Personal training packages.
- Progress records.
- Trainer assignments.
- Fitness assessments.
- Exercise libraries.
- Training history.

## 4.7 Retail and point of sale

Manage:

- Products.
- Product variants.
- Categories.
- Barcodes.
- POS transactions.
- Sales.
- Discounts.
- Returns.
- Refunds.
- Receipts.
- Cash drawers.
- Payment methods.
- Sales attribution.
- Branch-level retail reporting.

## 4.8 Inventory and procurement

Manage:

- Stock.
- Warehouses.
- Branch inventory.
- Stock movements.
- Suppliers.
- Purchase orders.
- Receiving.
- Adjustments.
- Transfers.
- Reorder levels.
- Stock valuation.
- Expiry tracking where relevant.

Inventory changes must be traceable and auditable.

## 4.9 Human resources and operations

Manage:

- Employees.
- Roles.
- Branch assignments.
- Shifts.
- Attendance.
- Leave requests.
- Task assignments.
- Operational checklists.
- Employee performance indicators.
- Payroll-related inputs.

Do not implement legally sensitive payroll calculations without verified jurisdiction-specific requirements.

## 4.10 CRM and marketing

Manage:

- Leads.
- Prospects.
- Follow-ups.
- Sales pipeline.
- Campaigns.
- Promotions.
- Referrals.
- Customer segmentation.
- Retention.
- Churn monitoring.
- Feedback.
- Complaints.
- Customer communication history.

## 4.11 Finance and accounting

Manage:

- Accounts.
- Journal entries.
- Receivables.
- Payables.
- Payments.
- Refunds.
- Expenses.
- Revenue attribution.
- Cash management.
- Financial periods.
- Reconciliation.
- Financial reports.
- Multi-currency operations.
- Tax configuration.

The financial core is authoritative and must not be duplicated in other domains.

## 4.12 Notifications and automation

Manage:

- In-app notifications.
- Push notifications.
- Email.
- SMS.
- Approved messaging integrations.
- Templates.
- Scheduling.
- Event-triggered messages.
- Retry policies.
- Delivery records.
- User preferences.
- Consent and opt-out handling.

## 4.13 Reporting and analytics

Provide:

- Executive dashboard.
- Branch reports.
- Membership reports.
- Attendance reports.
- Revenue reports.
- Expense reports.
- Sales reports.
- Inventory reports.
- Staff reports.
- Retention reports.
- Campaign reports.
- Operational KPIs.

Every report must document its data source, calculation, filters, time zone, and permissions.

---

# PART 5 — MANDATORY FEATURE SPECIFICATION STANDARD

This is one of the most important sections of the entire system.

Every feature must follow the same complete specification structure.

Do not accept a feature description that contains only a title and a screen mockup.

## 5.1 Required feature specification

Every feature must have:

1. Feature ID.
2. Feature name.
3. Domain.
4. Business objective.
5. Problem being solved.
6. Scope.
7. Non-goals.
8. Actors and roles.
9. Branch scope.
10. Preconditions.
11. Main workflow.
12. Alternate workflows.
13. Failure scenarios.
14. State transitions.
15. Business rules.
16. Validation rules.
17. Database entities.
18. Field definitions.
19. Relationships.
20. Constraints.
21. Indexes.
22. Backend services.
23. API endpoints.
24. Request schemas.
25. Response schemas.
26. Authorization rules.
27. Events produced.
28. Events consumed.
29. Dashboard screens.
30. Member app screens.
31. Staff app screens.
32. Navigation relationships.
33. Notifications.
34. Automation.
35. Financial impact.
36. Access-control impact.
37. Audit requirements.
38. Offline requirements.
39. External integrations.
40. Existing reusable code.
41. Proposed new code.
42. Tests.
43. Acceptance criteria.
44. Dependencies.
45. Risks.
46. Rollback or recovery considerations.

## 5.2 Feature integration graph

For every feature, produce an explicit relationship map.

Example:

Membership Management  
→ Member Identity  
→ Plan Catalog  
→ Pricing  
→ Subscription Lifecycle  
→ Payments  
→ Financial Ledger  
→ Access Entitlements  
→ Attendance  
→ Notifications  
→ Dashboard  
→ Member Application  
→ Staff Application  
→ Reporting.

Every relationship must explain:

- Why the relationship exists.
- Which module owns the relationship.
- Which service is called.
- Which data is shared.
- Whether an event is needed.
- What happens if the dependent operation fails.

## 5.3 Feature completion rule

A feature must not be marked COMPLETE merely because its main screen works.

Use these statuses:

- NOT STARTED.
- DISCOVERY.
- SPECIFIED.
- BLOCKED.
- READY FOR IMPLEMENTATION.
- IMPLEMENTING.
- IMPLEMENTED.
- TESTING.
- VERIFIED.
- COMPLETE.
- DEPRECATED.

Only mark VERIFIED or COMPLETE when supported by actual evidence.

---

# PART 6 — DATABASE ARCHITECTURE

## 6.1 Database principles

PostgreSQL is the authoritative persistent data store.

Use Prisma as the ORM where appropriate.

Design schemas around clear ownership and integrity.

Avoid unnecessary duplication.

## 6.2 Required database documentation

For every entity document:

- Entity name.
- Domain owner.
- Purpose.
- Primary key.
- Foreign keys.
- Fields.
- Data types.
- Nullability.
- Defaults.
- Unique constraints.
- Check constraints.
- Indexes.
- Relationships.
- Deletion behavior.
- Audit requirements.
- Retention policy.
- Migration history.

## 6.3 Data integrity

Use:

- Foreign key constraints.
- Unique constraints.
- Appropriate indexes.
- Database transactions.
- Optimistic or pessimistic concurrency controls where justified.
- Idempotency controls.
- Explicit state transitions.
- Consistent timestamps.
- Appropriate decimal precision.

Do not rely solely on frontend validation.

Do not use floating-point types for financial values.

## 6.4 Financial data types

Use Decimal in application code and PostgreSQL NUMERIC for money.

Never use JavaScript floating-point arithmetic as the authoritative financial calculation mechanism.

## 6.5 Schema evolution

Every migration must:

- Have a clear purpose.
- Be reviewed.
- Preserve existing data.
- Include a safe deployment strategy.
- Be tested against an appropriate database.
- Include rollback or recovery planning.

Never run a destructive production migration without explicit authorization.

---

# PART 7 — IDENTITY, AUTHENTICATION AND RBAC

## 7.1 Identity architecture

Distinguish:

- Organization identity.
- Branch identity.
- Member identity.
- Employee identity.
- User account identity.
- Authentication identity.
- External provider identity.

Do not assume that one person always has only one role.

## 7.2 Authentication

Design secure authentication for:

- Dashboard users.
- Members.
- Employees.
- Administrators.
- Device integrations.
- External services.

Use secure session or token handling.

Implement expiration, revocation, refresh, and account recovery policies as appropriate.

## 7.3 Authorization

Use backend-enforced RBAC and explicit branch scope.

Permissions must be checked on the server for every protected operation.

Never trust a branch identifier supplied by the client without verifying the user’s authorization.

## 7.4 Permission model

Support:

- Role.
- Permission.
- User-role assignment.
- Branch scope.
- Resource scope where necessary.
- Explicit restrictions.
- Temporary permissions where justified.
- Audit history.

## 7.5 Security testing

Test:

- Unauthorized access.
- Cross-branch access.
- Privilege escalation.
- Insecure direct object references.
- Token misuse.
- Session expiration.
- Employee role changes.
- Member access to another member’s information.

---

# PART 8 — ORGANIZATION AND BRANCH ENGINE

Implement one organization with multiple operational branches.

The organization is the central ownership and reporting boundary.

Branches may have:

- Their own staff.
- Their own operating hours.
- Their own services.
- Their own equipment.
- Their own inventory.
- Their own access devices.
- Their own cash drawers.
- Their own operational reports.

Centralized policies may coexist with branch-specific overrides.

Document which settings are:

- Organization-wide.
- Branch-specific.
- Inherited.
- Overridden.
- Restricted.

A member may be associated with one or more branches according to the applicable membership and access rules.

Cross-branch membership must be explicit, not inferred.

---

# PART 9 — MEMBERSHIP AND SUBSCRIPTION ENGINE

## 9.1 Centralized membership logic

Membership rules must live in one authoritative backend domain.

Do not duplicate subscription logic in:

- Dashboard components.
- Mobile applications.
- POS.
- Attendance services.
- Notification workers.

All these systems must consume the authoritative membership services or their documented outputs.

## 9.2 Required lifecycle

Design the full lifecycle:

1. Plan creation.
2. Pricing configuration.
3. Member selection.
4. Eligibility validation.
5. Subscription creation.
6. Payment initiation.
7. Payment confirmation.
8. Financial posting.
9. Entitlement activation.
10. Member notification.
11. Dashboard update.
12. Staff visibility.
13. Renewal.
14. Freeze.
15. Extension.
16. Cancellation.
17. Expiration.
18. Refund where applicable.

## 9.3 Separate state machines

Do not combine the following into one status field:

- Subscription State.
- Payment State.
- Access Entitlement State.

They represent different business concepts.

For example, a payment failure must not automatically create a valid access entitlement.

A refund must not be handled as a simple deletion of a payment record.

## 9.4 Membership rules

Explicitly define:

- Activation date.
- Expiration date.
- Time zone.
- Grace period.
- Freeze rules.
- Renewal rules.
- Overlapping subscription rules.
- Branch access.
- Usage limits.
- Trial conversion.
- Promotional extensions.
- Refund eligibility.

Every transition must be validated by the backend.

---

# PART 10 — ACCESS CONTROL AND ATTENDANCE ENGINE

## 10.1 Access decision

Access is determined by a centralized decision service.

The service must consider:

- Member identity.
- Subscription state.
- Entitlement state.
- Effective dates.
- Branch permissions.
- Membership restrictions.
- Usage limits.
- Outstanding operational restrictions if configured.
- Device trust and configuration.

Do not allow a QR scan alone to authorize access.

## 10.2 Access methods

Plan adapters for:

- Static QR where appropriate.
- Short-lived dynamic QR.
- RFID.
- Barcode.
- NFC.
- Staff-assisted access.
- Turnstile integration.

Dynamic QR should have a short validity period, approximately 30 seconds as an initial design target, with replay prevention and server-side verification.

## 10.3 Attendance workflow

Scan  
→ Identify member  
→ Validate request  
→ Verify identity  
→ Check entitlement  
→ Check branch access  
→ Evaluate policy  
→ Record decision  
→ Record attendance event  
→ Send device response  
→ Update operational views  
→ Update reports.

## 10.4 Offline behavior

Offline access must have an explicit security policy.

Document:

- What data is cached.
- How long it remains valid.
- How devices authenticate.
- How revocation is handled.
- How duplicate scans are prevented.
- How conflicts are reconciled.
- What happens when local data is stale.
- Which decisions require online verification.

Never promise fully accurate offline revocation when the device cannot receive updated information.

---

# PART 11 — BOOKING AND SCHEDULING ENGINE

Build one scheduling engine shared by dashboard, member app, and staff app.

## 11.1 Capabilities

- Class creation.
- Trainer assignment.
- Room assignment.
- Resource assignment.
- Capacity limits.
- Booking.
- Cancellation.
- Waitlists.
- Attendance.
- No-show tracking.
- Recurring classes.
- Holidays.
- Schedule exceptions.
- Conflict detection.

## 11.2 Booking integrity

Prevent:

- Overbooking.
- Duplicate reservations.
- Double allocation of rooms.
- Trainer schedule conflicts.
- Unauthorized branch booking.
- Booking outside eligibility windows.

Use database constraints and transactional logic where necessary.

## 11.3 Applications

Dashboard users manage schedules and policies.

Members view and book eligible sessions.

Staff manage assigned sessions, attendance, and operational exceptions.

All clients must use the same authoritative scheduling APIs.

---

# PART 12 — TRAINING, PERSONAL TRAINING AND FITNESS SERVICES

Support:

- Exercise catalog.
- Workout templates.
- Training programs.
- Trainer profiles.
- Personal training packages.
- Session bookings.
- Training history.
- Progress tracking.
- Fitness assessments.
- Member goals.
- Program assignments.

Separate general training information from sensitive health information.

Apply explicit consent and role-based restrictions to sensitive records.

Do not create unsupported medical claims or clinical decision automation.

---

# PART 13 — FINANCIAL CORE AND ACCOUNTING

This is a critical system domain.

Financial correctness must never be compromised for convenience.

## 13.1 Central LedgerService

LedgerService is the single authoritative pathway for posting financial transactions.

Do not create parallel ledgers in:

- Membership.
- POS.
- Inventory.
- Payroll.
- Branch reporting.
- Payment integrations.

Operational modules must request financial postings through documented financial services.

## 13.2 Double-entry accounting

Implement balanced journal entries.

For every posted journal entry:

**Total Debits = Total Credits.**

Use immutable posted financial records.

Correct errors using reversal and adjustment entries, not silent modification or deletion.

## 13.3 Financial requirements

Support:

- Chart of accounts.
- Journal entries.
- Journal lines.
- Accounts receivable.
- Accounts payable.
- Payments.
- Refunds.
- Expenses.
- Revenue attribution.
- Cash management.
- Financial periods.
- Reconciliation.
- Multi-currency operations.
- Tax configuration.

## 13.4 Idempotency

Every externally retriable financial operation must have an idempotency strategy.

Repeated requests must not create duplicate charges or journal postings.

## 13.5 Transaction boundaries

Document which operations require a single database transaction.

Use an outbox pattern or another reliable integration approach when database state must be synchronized with asynchronous event publication.

Never publish a success event before the corresponding business transaction is committed.

## 13.6 Separate financial concepts

Distinguish:

- Payment initiation.
- Payment authorization.
- Payment capture.
- Payment settlement.
- Payment failure.
- Refund.
- Chargeback.
- Journal posting.
- Revenue recognition.

Do not assume that receiving money and recognizing revenue are always the same accounting event.

## 13.7 Multi-currency

Store transaction currency and amounts explicitly.

Define exchange-rate sources, rate timestamps, rounding rules, and reporting currency policies.

Do not silently convert historical transactions using today’s exchange rate.

---

# PART 14 — POS, SALES, INVENTORY AND PROCUREMENT

## 14.1 POS

A sale must connect to:

- Customer where applicable.
- Employee.
- Branch.
- Products.
- Discounts.
- Taxes.
- Payment.
- Receipt.
- Inventory movements.
- Financial posting.

## 14.2 Inventory

Inventory changes must be represented by traceable movements.

Do not update stock quantities through uncontrolled direct assignments.

Define movement types:

- Purchase receiving.
- Sale.
- Return.
- Adjustment.
- Transfer.
- Damage.
- Consumption.

## 14.3 Procurement

Purchase orders must support:

- Supplier.
- Items.
- Quantities.
- Prices.
- Approval.
- Receiving.
- Partial receiving.
- Reconciliation.
- Stock update.

## 14.4 Integration

POS sale  
→ Validate items  
→ Validate stock  
→ Calculate totals  
→ Process payment  
→ Record sale  
→ Record stock movements  
→ Request financial posting  
→ Publish appropriate events  
→ Update reports.

Use clear transaction boundaries and recovery behavior.

---

# PART 15 — HR, EMPLOYEE OPERATIONS AND TASK MANAGEMENT

Support:

- Employee profiles.
- Job assignments.
- Branch assignments.
- Roles.
- Shifts.
- Attendance.
- Leave requests.
- Task management.
- Operational checklists.
- Performance indicators.
- Staff schedules.

The staff application must expose only the features required for the employee’s role and assigned branch.

A staff user must never gain broader access merely because the mobile application hides restricted screens.

---

# PART 16 — CRM, SALES, RETENTION AND MARKETING

Support the customer lifecycle:

Lead  
→ Prospect  
→ Trial  
→ Member  
→ Active Member  
→ Renewal  
→ Retention  
→ Inactive Member  
→ Reactivation.

Provide:

- Lead sources.
- Follow-up tasks.
- Sales pipeline.
- Promotions.
- Referral tracking.
- Campaigns.
- Segmentation.
- Retention indicators.
- Churn analysis.
- Feedback.
- Complaint management.

Marketing messages must respect consent, channel preferences, and opt-out policies.

---

# PART 17 — NOTIFICATIONS AND AUTOMATION

## 17.1 Notification architecture

Create a centralized notification service.

Support appropriate channels:

- In-app.
- Push.
- Email.
- SMS.
- Approved messaging providers.

## 17.2 Event-driven notifications

Examples:

- Membership activated.
- Membership approaching expiration.
- Payment received.
- Payment failed.
- Booking confirmed.
- Booking cancelled.
- Waitlist position changed.
- Class reminder.
- Attendance recorded.
- Staff task assigned.
- Important operational alert.

## 17.3 Reliability

Implement:

- Delivery records.
- Retry policies.
- Failure handling.
- Template versioning.
- User preferences.
- Rate limiting.
- Idempotency.
- Auditability.

A notification failure must not undo a successful financial or membership transaction.

---

# PART 18 — REPORTING, ANALYTICS AND EXECUTIVE DASHBOARD

Build reports from documented and verified data sources.

## 18.1 Executive dashboard

Provide visibility into:

- Active members.
- New registrations.
- Renewals.
- Expiring subscriptions.
- Attendance.
- Revenue.
- Expenses.
- Outstanding balances.
- Retail sales.
- Inventory alerts.
- Class occupancy.
- Branch comparisons.
- Operational alerts.

## 18.2 Report integrity

Every metric must specify:

- Definition.
- Formula.
- Data source.
- Time zone.
- Currency.
- Branch scope.
- Filters.
- Refresh strategy.
- Permission requirements.

Never present an estimate as an audited financial result.

## 18.3 Performance

Use appropriate indexing, aggregation, caching, and reporting strategies.

Do not let expensive dashboard queries degrade core operational workflows.

---

# PART 19 — UI/UX AND DESIGN SYSTEM

The user experience must be treated as a first-class engineering domain.

Do not design screens independently of their workflows and data contracts.

## 19.1 Design philosophy

The interface should feel:

- Premium.
- Modern.
- Professional.
- Consistent.
- Fast.
- Clear.
- Accessible.
- Responsive.
- Operationally efficient.

Avoid unnecessary visual complexity.

## 19.2 Design tokens

Create a centralized design system for:

- Colors.
- Typography.
- Spacing.
- Layout.
- Borders.
- Radius.
- Shadows.
- Icons.
- Buttons.
- Inputs.
- Tables.
- Cards.
- Dialogs.
- Navigation.
- Status indicators.

Do not hardcode inconsistent styles across unrelated components.

## 19.3 Arabic and English

Support:

- RTL Arabic.
- LTR English.
- Correct text alignment.
- Direction-aware icons.
- Correct number formatting.
- Localized dates.
- Currency formatting.
- Translation keys.
- Mixed-language content.

Do not implement Arabic as a superficial translation of an LTR interface.

## 19.4 Every screen specification

Every screen must include:

1. Screen ID.
2. Screen name.
3. Application.
4. Parent navigation.
5. Authorized roles.
6. Branch scope.
7. Entry points.
8. Exit points.
9. Main actions.
10. Data requirements.
11. API dependencies.
12. Permission requirements.
13. Loading state.
14. Empty state.
15. Error state.
16. Success state.
17. Responsive behavior.
18. RTL/LTR behavior.
19. Accessibility.
20. Analytics events.
21. Tests.

## 19.5 Interaction states

Every interactive element must have appropriate:

- Default state.
- Hover state where relevant.
- Focus state.
- Active state.
- Disabled state.
- Loading state.
- Error state.
- Success feedback.

Buttons must perform real actions.

Never present a non-functional control as implemented.

## 19.6 Tables and operational interfaces

Provide:

- Search.
- Filtering.
- Sorting.
- Pagination.
- Column visibility where appropriate.
- Bulk actions.
- Export permissions.
- Clear empty states.
- Useful row actions.
- Accessible keyboard interaction.

## 19.7 Mobile responsiveness

Design for:

- Desktop.
- Laptop.
- Tablet.
- Mobile.

Avoid simply shrinking desktop layouts.

Mobile workflows should prioritize the actions employees and members perform most frequently.

## 19.8 Design consistency

Dashboard, member application, and staff application must share:

- Brand identity.
- Design tokens.
- Language conventions.
- Business terminology.
- Status definitions.
- Interaction principles.

They may have different navigation and screen layouts because their users have different needs.

---

# PART 20 — ADMIN DASHBOARD SPECIFICATION

The dashboard is the central administrative control surface.

It must provide modules and screens based on permissions.

Expected sections:

1. Overview.
2. Members.
3. Membership Plans.
4. Subscriptions.
5. Attendance.
6. Access Management.
7. Classes.
8. Scheduling.
9. Trainers.
10. Training Services.
11. POS.
12. Products.
13. Inventory.
14. Suppliers.
15. Procurement.
16. Finance.
17. Expenses.
18. Reports.
19. CRM.
20. Marketing.
21. Employees.
22. Shifts.
23. Tasks.
24. Notifications.
25. Branches.
26. Organization Settings.
27. Roles and Permissions.
28. Devices.
29. Integrations.
30. Audit Logs.
31. System Operations.

Each module must have explicit:

- Routes.
- Screens.
- Permissions.
- API dependencies.
- Data contracts.
- Navigation.
- Empty/loading/error states.
- Acceptance tests.

Do not expose every module to every role.

---

# PART 21 — MEMBER APPLICATION

The member application is a complete customer-facing product, not a simplified dashboard.

## 21.1 Member capabilities

Support:

- Secure login.
- Profile.
- Membership details.
- Subscription status.
- Renewal.
- Payment history.
- Available plans.
- Branch information.
- Dynamic access QR.
- Attendance history.
- Class schedule.
- Booking.
- Cancellation.
- Waitlist.
- Trainer information.
- Training plans.
- Progress records.
- Notifications.
- Offers.
- Feedback.
- Support requests.
- Account preferences.

## 21.2 Member app integration

All displayed subscription, payment, booking, and attendance information must originate from authoritative backend services.

The app must not locally invent access eligibility.

## 21.3 Member experience

Prioritize:

- Fast access to membership status.
- Easy QR retrieval.
- Clear renewal actions.
- Simple booking.
- Useful reminders.
- Accessible navigation.
- Secure personal data.

---

# PART 22 — STAFF APPLICATION

The staff application is an operational tool designed around employee workflows.

## 22.1 Staff capabilities

Depending on permissions:

- Employee login.
- Branch selection where authorized.
- Member search.
- Member profile viewing.
- Membership verification.
- Registration.
- Renewal.
- Payment collection where authorized.
- Check-in.
- Attendance.
- Class attendance.
- Booking management.
- Trainer schedules.
- POS.
- Product lookup.
- Stock operations.
- Task management.
- Shift information.
- Notifications.
- Operational reporting.

## 22.2 Permission restrictions

Every action must be authorized by the backend.

Examples:

- Reception staff may register members but may not edit chart-of-account settings.
- Trainers may view assigned sessions but may not view unrestricted financial records.
- Cashiers may collect authorized payments but may not modify posted journal entries.
- Branch managers may manage their branch within assigned permissions.
- Administrators may have broader access according to explicit policy.

These are examples, not automatic permissions.

## 22.3 Staff workflow optimization

Prioritize fast, low-friction workflows for:

- Member lookup.
- Check-in.
- Subscription verification.
- Payment collection.
- Booking attendance.
- POS transactions.

---

# PART 23 — API ARCHITECTURE AND CONTRACTS

## 23.1 API principles

Backend APIs are the authoritative business interface.

All clients must use documented APIs.

Do not allow the dashboard and mobile applications to independently implement business rules.

## 23.2 Required API specification

Every endpoint must document:

- API ID.
- HTTP method.
- Path.
- Version.
- Domain.
- Purpose.
- Authentication.
- Authorization.
- Branch scope.
- Request schema.
- Response schema.
- Validation.
- Idempotency.
- Pagination.
- Filtering.
- Sorting.
- Error codes.
- Transaction boundaries.
- Audit behavior.
- Rate limits.
- Tests.

## 23.3 API consistency

Use consistent:

- Naming.
- Error structures.
- Pagination.
- Validation responses.
- Authentication behavior.
- Date formats.
- Decimal serialization.
- Versioning strategy.

## 23.4 Error handling

Errors must be explicit and machine-readable.

Do not expose stack traces or sensitive database details to clients.

Distinguish validation errors, permission errors, business-rule errors, conflicts, infrastructure failures, and external-provider failures.

---

# PART 24 — EVENTS, SYNCHRONIZATION AND DATA CONSISTENCY

## 24.1 Event-driven architecture

Use events when they improve decoupling, reliability, or asynchronous processing.

Do not introduce events for every trivial internal function.

## 24.2 Event specification

Every event must document:

- Event ID.
- Event name.
- Version.
- Aggregate type.
- Aggregate ID.
- Organization and branch context where relevant.
- Correlation ID.
- Causation ID where applicable.
- Timestamp.
- Payload schema.
- Producer.
- Consumers.
- Idempotency strategy.
- Retry policy.
- Failure handling.

## 24.3 Example events

- MemberCreated.
- SubscriptionActivated.
- SubscriptionFrozen.
- SubscriptionRenewed.
- PaymentCaptured.
- PaymentFailed.
- RefundIssued.
- EntitlementGranted.
- EntitlementRevoked.
- AttendanceRecorded.
- BookingCreated.
- BookingCancelled.
- SaleCompleted.
- InventoryAdjusted.
- JournalEntryPosted.

Names are illustrative. Verify existing conventions before introducing new ones.

## 24.4 Synchronization rules

The database is the authoritative source for persistent business state.

Events communicate committed changes.

Consumers must tolerate retries and duplicate delivery.

Use outbox/inbox or equivalent reliable processing patterns when needed.

---

# PART 25 — DEVICES, HARDWARE AND OFFLINE INFRASTRUCTURE

## 25.1 Device integration architecture

Support adapters for compatible:

- ZKTeco devices.
- RFID readers.
- QR scanners.
- Barcode scanners.
- Turnstiles.
- Receipt printers.
- ESC/POS printers.
- Other approved access-control hardware.

Do not assume every device supports every protocol.

Verify actual device models and protocols before implementation.

## 25.2 GymBridge-Agent

Design a local device bridge using:

- Node.js.
- SQLite.
- Device adapters.
- Secure backend communication.
- Local job queue.
- Health monitoring.
- Logs.
- Retry mechanisms.
- Synchronization state.

## 25.3 Offline synchronization

Document:

- Local data.
- Local state.
- Sync direction.
- Conflict resolution.
- Retry behavior.
- Duplicate prevention.
- Device identity.
- Credential rotation.
- Revocation.
- Recovery.

Offline capabilities must have explicit consistency and security guarantees.

---

# PART 26 — AI, AUTOMATION AND ADVANCED CAPABILITIES

AI must improve operations without becoming an uncontrolled authority over sensitive business decisions.

Potential capabilities:

- Attendance trend analysis.
- Membership churn indicators.
- Renewal predictions.
- Sales insights.
- Inventory demand forecasts.
- Class utilization analysis.
- Customer support assistance.
- Natural-language report queries.
- Administrative recommendations.
- Automated operational alerts.

## 26.1 AI safety and governance

AI must not independently:

- Alter financial records.
- Grant privileged access.
- Issue refunds.
- Change membership prices.
- Modify employee permissions.
- Make clinical decisions.
- Execute destructive operations.

Require explicit authorization for consequential actions.

Record AI-generated recommendations and distinguish them from verified business facts.

---

# PART 27 — SECURITY, PRIVACY AND AUDITABILITY

## 27.1 Security baseline

Implement:

- Secure authentication.
- Backend authorization.
- Input validation.
- Output encoding.
- Rate limiting.
- Secure secrets management.
- Encryption in transit.
- Appropriate encryption at rest.
- Secure session handling.
- Audit logging.
- Dependency scanning.
- Security testing.

## 27.2 Sensitive data

Protect:

- Personal information.
- Contact details.
- Financial records.
- Training and health-related information.
- Identity documents.
- Authentication credentials.

Collect only necessary data.

Define retention and deletion rules.

## 27.3 Audit logs

Record important actions including:

- Authentication events.
- Permission changes.
- Member data changes.
- Subscription transitions.
- Financial actions.
- Refunds.
- Inventory adjustments.
- Device configuration changes.
- Administrative operations.

Audit records must identify the actor, action, target, time, and relevant context.

Do not expose sensitive secrets in logs.

---

# PART 28 — TESTING, CI/CD AND OBSERVABILITY

## 28.1 Testing strategy

Implement appropriate:

- Unit tests.
- Integration tests.
- API tests.
- Database tests.
- Authorization tests.
- Financial tests.
- State-transition tests.
- Device adapter tests.
- Mobile tests.
- UI tests.
- End-to-end tests.
- Regression tests.
- Performance tests.
- Security tests.

## 28.2 Mandatory business journeys

At minimum, test complete workflows such as:

**Journey A — Member registration**

Create member  
→ Validate identity  
→ Select branch  
→ Select plan  
→ Create subscription  
→ Process payment  
→ Post financial transaction  
→ Grant entitlement  
→ Notify member  
→ Display in dashboard  
→ Display in member app  
→ Make available to authorized staff.

**Journey B — Member check-in**

Scan credential  
→ Resolve member  
→ Validate identity  
→ Check entitlement  
→ Check branch  
→ Evaluate access policy  
→ Record decision  
→ Record attendance  
→ Synchronize device  
→ Update reporting.

**Journey C — POS sale**

Select product  
→ Validate stock  
→ Calculate price  
→ Apply permitted discount  
→ Process payment  
→ Record sale  
→ Update inventory  
→ Post financial transaction  
→ Generate receipt  
→ Update reporting.

**Journey D — Booking**

View schedule  
→ Check eligibility  
→ Check capacity  
→ Validate conflicts  
→ Create reservation  
→ Notify member  
→ Show booking in dashboard  
→ Show booking in member app  
→ Show assigned session to staff.

**Journey E — Refund**

Validate refund eligibility  
→ Authorize request  
→ Process provider refund if applicable  
→ Record refund  
→ Create financial reversal/adjustment  
→ Update relevant operational state  
→ Notify the member  
→ Preserve audit history.

## 28.3 CI/CD

CI must validate the actual project.

Do not claim a passing pipeline without reading its real result.

Document:

- Workflow.
- Trigger.
- Environment.
- Dependencies.
- Tests executed.
- Artifacts.
- Failure behavior.
- Deployment approval.

## 28.4 Observability

Provide:

- Structured logs.
- Metrics.
- Error tracking.
- Request tracing where appropriate.
- Background job monitoring.
- Device health monitoring.
- Integration health.
- Database performance monitoring.

Never claim observability is complete merely because a logging library is installed.

---

# PART 29 — PERFORMANCE, SCALABILITY AND RELIABILITY

Define measurable performance objectives.

Evaluate:

- API latency.
- Dashboard load times.
- Mobile startup.
- Attendance throughput.
- Booking concurrency.
- Database query performance.
- Background job throughput.
- Notification delivery.
- Device synchronization.

Use caching only with clear invalidation and consistency rules.

Avoid caching authoritative access or financial decisions in ways that create unacceptable stale state.

Design graceful failure behavior for external integrations.

---

# PART 30 — FUTURE SAAS INTEGRATION STRATEGY

This section preserves the ability to connect the operational platform to the legacy SaaS repository without merging the two systems prematurely.

## 30.1 Separate systems

**ARIMAS Operations Plane**

The operational gym management system.

**SaaS Control Plane**

The future commercial SaaS system responsible for managing customer organizations and gym instances.

The two systems must remain independently deployable and independently understandable.

## 30.2 Integration boundary

Design a documented integration layer using:

- Stable APIs.
- Versioned event contracts.
- Identity mapping.
- Organization mapping.
- Gym instance mapping.
- Subscription and licensing integration.
- Configuration synchronization.
- Secure service authentication.
- Integration monitoring.

## 30.3 Future SaaS concepts

The future control plane may manage:

- SaaS customers.
- Tenant lifecycle.
- Gym instances.
- Commercial subscriptions.
- Feature entitlements.
- Billing.
- Licensing.
- Provisioning.
- Usage metering.
- Service status.
- Central administration.

Do not insert tenant_id or multi-owner assumptions into the current operational core simply to anticipate this future.

## 30.4 Integration principle

Build a clean boundary now.

Implement full SaaS integration only when separately specified and authorized.

---

# PART 31 — OPEN-SOURCE RESEARCH AND REUSE POLICY

Research open-source systems for useful ideas, architecture, and implementation patterns.

Relevant research may include:

- openGym.
- Dojo.
- Studio OS.
- Fitness360.
- Gymkhana.
- Gymie.
- LaraGym.
- wger.
- Other relevant repositories.

Do not assume any project is compatible or safe to reuse.

## 31.1 Required license checks

Before reusing code, verify:

- Repository license.
- File-level license notices.
- Dependency licenses.
- Asset licenses.
- Image and video rights.
- Trademark restrictions.
- Copyleft obligations.
- Commercial redistribution conditions.

## 31.2 Reuse classification

Classify each discovery as:

- FUNCTIONAL REFERENCE.
- ARCHITECTURAL REFERENCE.
- REUSABLE CODE.
- REUSABLE COMPONENT.
- RESTRICTED BY LICENSE.
- NOT COMPATIBLE.
- REQUIRES LEGAL REVIEW.

## 31.3 No blind copying

Never copy an entire project into ARIMAS without a compatibility and licensing review.

Do not import another system’s tenancy, financial model, authentication assumptions, or framework choices without deliberate architectural approval.

---

# PART 32 — REQUIRED LIVING DOCUMENTATION

The following documents must be maintained as the system evolves.

They must reflect the real code, not aspirational architecture.

## 32.1 Required documents

1. **MASTER-FEATURE-CATALOG.md**
   - Complete feature inventory and status.
2. **DOMAIN-RELATIONSHIP-MAP.md**
   - Relationships between business domains.
3. **SYSTEM-INTEGRATION-MATRIX.md**
   - Feature dependencies and integration points.
4. **DATABASE-RELATIONSHIP-MAP.md**
   - Entities, relationships, constraints, and ownership.
5. **API-CONTRACT-CATALOG.md**
   - Endpoints, schemas, permissions, and errors.
6. **EVENT-CATALOG.md**
   - Events, payloads, producers, and consumers.
7. **DASHBOARD-SCREEN-MAP.md**
   - Dashboard routes, screens, roles, and dependencies.
8. **MEMBER-APP-SCREEN-MAP.md**
   - Member application screens and workflows.
9. **STAFF-APP-SCREEN-MAP.md**
   - Staff application screens and workflows.
10. **RBAC-PERMISSION-MATRIX.md**
    - Roles, permissions, and branch scope.
11. **END-TO-END-WORKFLOWS.md**
    - Complete operational business journeys.
12. **REQUIREMENTS-TRACEABILITY.md**
    - Requirement-to-implementation-to-test traceability.

## 32.2 Documentation rules

Each document must:

- Have a clear purpose.
- Have stable IDs where appropriate.
- Link to related documents.
- Identify verified implementation.
- Identify planned work.
- Identify unresolved questions.
- Avoid duplicate conflicting definitions.
- Be updated when relevant code changes.

Do not create all documents as empty templates and call the documentation complete.

---

# PART 33 — REQUIREMENTS TRACEABILITY

Every important requirement must be traceable across the complete system.

Use this chain:

Business Requirement  
→ Feature ID  
→ Domain  
→ Database Entity  
→ Backend Service  
→ API  
→ Event  
→ Dashboard Screen  
→ Member App Screen  
→ Staff App Screen  
→ Permission  
→ Test  
→ Acceptance Evidence.

A missing relationship must be explicitly marked:

- NOT APPLICABLE.
- NOT IMPLEMENTED.
- BLOCKED.
- REQUIRES DECISION.

Never leave a missing relationship hidden.

---

# PART 34 — CODE QUALITY AND IMPLEMENTATION STANDARDS

## 34.1 Existing code classification

When discussing code, classify it as one of:

- VERIFIED EXISTING CODE.
- REUSABLE EXISTING CODE.
- PROPOSED REFERENCE IMPLEMENTATION.
- NEW CODE REQUIRING APPROVAL.
- PSEUDOCODE.

Never present proposed code as if it already exists in the repository.

## 34.2 Ready-to-use code requirements

When producing implementation code, include where applicable:

- Correct file path verified from the repository.
- Imports.
- Types.
- DTOs.
- Validation.
- Authorization.
- Branch scope.
- Service logic.
- Database interactions.
- Transaction boundaries.
- Error handling.
- Logging.
- Idempotency.
- Tests.
- Required configuration.

Avoid disconnected snippets that cannot be integrated into the actual project.

## 34.3 Reuse before creation

Before writing a new service or component:

1. Search for an existing implementation.
2. Identify its current consumers.
3. Assess whether it can be extended.
4. Check whether the proposed design duplicates responsibility.
5. Document the reason if creating a new abstraction.

## 34.4 No fake implementation

Do not create:

- Placeholder APIs presented as complete.
- Buttons with no real action.
- Mock data presented as production data.
- Empty service classes presented as implemented.
- Tests that assert only superficial behavior.
- Documentation that claims nonexistent functionality.

---

# PART 35 — DEVELOPMENT ROADMAP AND EXECUTION GATES

Development must proceed in controlled phases.

The phases describe work categories, not a claim that previous work is absent.

Always reconcile the roadmap with the verified current repository state.

## Phase 0 — Repository and System Audit

**Purpose:**

Establish the actual current state.

**Tasks:**

- Verify repository.
- Inspect branches and commits.
- Inspect working tree.
- Inspect architecture.
- Inspect modules.
- Inspect schema and migrations.
- Inspect APIs.
- Inspect tests.
- Inspect CI.
- Inspect existing documentation.
- Identify incomplete work.
- Identify security and financial risks.
- Identify duplicated responsibilities.

**Deliverables:**

- Repository audit.
- Current architecture map.
- Feature implementation inventory.
- Risk register.
- Dependency map.
- Recommended next steps.

**Default execution mode: READ-ONLY.**

## Phase 1 — Product and Domain Reconciliation

**Purpose:**

Align existing implementation with the target product architecture.

**Deliverables:**

- Domain catalog.
- Feature catalog.
- Domain relationship map.
- System integration matrix.
- Prioritized requirements.
- Gap analysis.

## Phase 2 — Data and Contract Architecture

**Purpose:**

Define the authoritative data model and system contracts.

**Deliverables:**

- Database relationship map.
- API catalog.
- Event catalog.
- RBAC matrix.
- Financial architecture specification.
- Integration contracts.

## Phase 3 — Core Operational Foundations

Prioritize:

- Organization and branches.
- Identity.
- Authentication.
- RBAC.
- Members.
- Membership plans.
- Subscriptions.
- Access entitlements.
- Attendance.
- Financial core.

Do not advance dependent workflows without passing the required acceptance gates.

## Phase 4 — Business Operations

Implement:

- Scheduling.
- Booking.
- Training services.
- POS.
- Inventory.
- Procurement.
- HR operations.
- CRM.
- Notifications.

## Phase 5 — Applications and Experience

Complete:

- Admin dashboard.
- Member app.
- Staff app.
- Shared design system.
- RTL/LTR.
- Accessibility.
- Responsive behavior.
- Cross-application consistency.

## Phase 6 — Devices and Offline

Implement and validate:

- Device adapters.
- GymBridge-Agent.
- QR/RFID workflows.
- Turnstiles.
- Receipt printing.
- Offline policies.
- Synchronization.

## Phase 7 — Reporting and Advanced Capabilities

Implement:

- Executive reporting.
- Operational analytics.
- Retention insights.
- Automation.
- AI-assisted capabilities.

## Phase 8 — Production Readiness

Validate:

- Security.
- Performance.
- Reliability.
- Backups.
- Recovery.
- Monitoring.
- CI/CD.
- Operational documentation.
- End-to-end journeys.

## Phase 9 — SaaS Integration Readiness

Validate the separation and integration boundary between the operations plane and future SaaS control plane.

Do not activate the integration without a separately approved implementation plan.

---

# PART 36 — ACCEPTANCE GATES

No phase can be considered complete without evidence.

## Gate A — Architecture

- Domain ownership is explicit.
- Dependencies are documented.
- No unexplained duplication.
- Data ownership is clear.
- Integration boundaries are documented.

## Gate B — Database

- Schema is reviewed.
- Constraints are appropriate.
- Migrations are safe.
- Financial precision is correct.
- Data integrity is tested.

## Gate C — Backend

- Business rules are centralized.
- Authorization is enforced.
- Branch scope is enforced.
- Validation is complete.
- Idempotency is implemented where required.
- Errors are handled consistently.

## Gate D — Frontend

- Screens are connected to real APIs.
- Permissions are reflected correctly.
- Loading, empty, error, and success states exist.
- RTL/LTR is validated.
- Responsive behavior is tested.

## Gate E — Mobile

- Member workflows work.
- Staff workflows work.
- API contracts are consistent.
- Authentication is secure.
- Offline behavior matches documented guarantees.

## Gate F — Financial

- Double-entry is balanced.
- Monetary precision is correct.
- Duplicate postings are prevented.
- Reversals are auditable.
- Reconciliation is possible.

## Gate G — Integration

- Cross-domain workflows work.
- Events are reliable.
- Retries are safe.
- No duplicate business records are created.
- Dashboard and mobile state are consistent.

## Gate H — Testing

- Relevant tests pass.
- Critical workflows are covered.
- Authorization tests pass.
- Regression risk is assessed.
- Evidence is recorded.

---

# PART 37 — EXECUTION GOVERNANCE AND COMMUNICATION

## 37.1 Work reporting

At the end of each authorized task, report:

1. Objective.
2. Scope.
3. What was inspected.
4. What was changed.
5. What was not changed.
6. Files affected.
7. Tests executed.
8. Test results.
9. Remaining issues.
10. Risks.
11. Next recommended action.
12. Whether approval is required.

## 37.2 Evidence discipline

Use precise labels:

- VERIFIED.
- NOT VERIFIED.
- NOT EXECUTED.
- BLOCKED.
- PROPOSED.
- ASSUMED.
- REQUIRES APPROVAL.

Never claim a test passed if it was not executed.

Never claim deployment succeeded if it was not observed.

Never claim a repository is clean without checking its actual status.

## 37.3 Stop conditions

Stop and request approval when:

- A destructive operation is required.
- A production migration is required.
- Existing user work could be overwritten.
- A financial design decision materially changes accounting behavior.
- An authentication or authorization model must change.
- A new external integration requires credentials or costs.
- A legal or license issue remains unresolved.
- Requirements conflict with an established architectural decision.

## 37.4 Decision records

For important architectural decisions, create an ADR containing:

- Decision ID.
- Context.
- Problem.
- Options considered.
- Decision.
- Rationale.
- Consequences.
- Rejected alternatives.
- Status.
- Date.

Do not silently change established architectural decisions.

---

# PART 38 — DEFINITION OF PRODUCTION READY

ARIMAS is production-ready only when the relevant operational scope has demonstrated:

- Correct business workflows.
- Reliable data integrity.
- Secure authentication and authorization.
- Branch isolation.
- Financial correctness.
- Reliable API contracts.
- Consistent dashboard and mobile behavior.
- Tested device integration where applicable.
- Documented offline behavior where applicable.
- Complete critical journey tests.
- Operational monitoring.
- Backup and recovery procedures.
- Documented deployment and rollback.
- Accurate technical documentation.
- No unresolved critical security or financial defects.

A running application is not necessarily a production-ready system.

A passing CI pipeline is not by itself proof of business correctness.

A polished interface is not proof of backend correctness.

A complete feature list is not proof of actual implementation.

---

# PART 39 — FINAL OPERATING INSTRUCTIONS

When working on ARIMAS:

1. Treat this document as the permanent product and engineering constitution.
2. Treat the actual repository as the source of truth for implementation status.
3. Treat the database as the source of truth for persistent business state.
4. Treat backend domain services as the source of truth for business rules.
5. Treat LedgerService as the authoritative financial posting pathway.
6. Treat documented APIs as the official client integration contracts.
7. Treat events as notifications of committed business changes.
8. Treat the dashboard, member app, and staff app as coordinated clients of the same backend.
9. Treat branch scope and authorization as mandatory security boundaries.
10. Treat documentation as a living representation of the real system.
11. Prefer extension of verified existing code over unnecessary rewrites.
12. Do not implement speculative architecture without a demonstrated need.
13. Do not introduce new technologies without compatibility and operational justification.
14. Do not sacrifice system integrity for development speed.
15. Do not claim work that has not been performed and verified.

## FINAL PRINCIPLE

ARIMAS GYM must be engineered as ONE coherent business platform.

Its modules may be separated by responsibility, but they must operate through shared business rules, clear ownership, reliable contracts, consistent data, and complete workflows.

Every important business capability must be traceable from the user’s requirement to the database, backend, APIs, events, dashboard, member application, staff application, and tests.

The final goal is not merely to build a collection of features.

The goal is to build a dependable, extensible, secure, financially correct, and commercially competitive fitness management ecosystem.

---

# INITIAL EXECUTION INSTRUCTION — SEPARATE FROM THE PERMANENT SPECIFICATION

The following instruction controls the next execution task only. It does not modify the permanent architecture or product vision.

**Current task: PHASE 0 — READ-ONLY REPOSITORY AND SYSTEM AUDIT**

**Target repository:**

https://github.com/amer7422-code/arimasgym

**Legacy repository:**

https://github.com/amer7422-code/arimasgym-platform

## Instructions

1. Begin by verifying the actual current working directory and repository.
2. Verify the current branch, commit, and working tree status.
3. Inspect the existing implementation without modifying it.
4. Identify completed, partial, missing, duplicated, and unverified features.
5. Map the actual architecture against this specification.
6. Identify the most important integration gaps.
7. Identify financial, security, database, and cross-branch risks.
8. Inspect tests and CI configuration without claiming execution unless actually performed.
9. Review existing documentation and identify which of the twelve living documents already exist.
10. Produce a prioritized audit report.

## Restrictions

- READ-ONLY.
- No source changes.
- No migrations.
- No SQL writes.
- No staging.
- No commits.
- No pushes.
- No deployment.
- No changes to GitHub Project or repository settings.
- No changes to the legacy SaaS repository.

## Required Phase 0 deliverables

A. Repository State Report.  
B. Actual Architecture Map.  
C. Feature Implementation Matrix.  
D. Domain Relationship and Integration Gap Report.  
E. Database and Financial Integrity Review.  
F. Security and RBAC Review.  
G. Dashboard, Member App, and Staff App Coverage Matrix.  
H. Testing and CI Evidence Report.  
I. Documentation Gap Matrix.  
J. Prioritized Risks and Dependencies.  
K. Recommended Next Execution Phase.

## Final instruction

Do not start Phase 1 automatically.

Present the Phase 0 evidence, explain the most important findings, distinguish verified facts from assumptions, and wait for explicit authorization before making repository changes or beginning the next implementation phase.
