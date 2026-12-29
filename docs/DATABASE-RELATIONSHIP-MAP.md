# ARIMAS GYM — Database Relationship Map

> **Freshness and environment boundary — 29 December 2026:** The current audited source baseline is `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec`. This physical-model map retains its earlier schema/migration snapshot and has not been regenerated against every current Prisma model and migration. The observed production Neon PostgreSQL 18.7 state had 93 applied migrations through `20261225050000_exp_01_expenses`; INV-01 migration `20261225070000_inv_01_costs_suppliers_purchases_transfers` was not applied at the audit point. Therefore, do not treat the main schema/migration set and production schema as identical. Reconcile separately against the exact main SHA and production migration metadata; no migration is authorized by this note.


**Document ID:** DOC-005  
**Baseline:** `main @ 91efa3572292ed4d1b0eaa0007eee9a6bcb6a0e8`  
**Authoritative schema:** `prisma/schema.prisma`  
**Migration set reviewed:** `20261204000000_init`, `20261204170000_auth_refresh_tokens`, `20261204180000_operations_finance`, `20261205120000_invoices_credit_notes_allocations`, `20261206100000_staff_password_change_required`, `20261206110000_revoke_legacy_refresh_sessions`  
**Last reviewed:** 2026-12-07

> The detailed model/FK inventory below was generated from an older schema baseline and is not the complete current physical model. The exact current Prisma schema is `prisma/schema.prisma` at `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec` (blob `30e4cba6ea111d2e44336a117d26050b7fb2c3d9`). Use §1.1 for current domain-family additions; re-read the schema and migrations for exact cardinality, indexes and SQL-only constraints before any schema work. This is not a proposed future SaaS schema.

## 1. Database invariants

## 1.1 Current schema-family reconciliation — main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec

The following model families are present in the current Prisma schema. This is a navigation summary, not a replacement for exact fields, relation cardinalities, indexes, constraints or migration SQL.

| Domain family | Current Prisma model examples |
|---|---|
| Organization and branch operations | BranchOpeningHours, BranchClosure, PlanType, PlanBranchPrice, FinancialPeriod |
| Identity and configurable RBAC | PermissionCatalog, CustomRole, RolePermissionSetting, RolePermissionChange |
| HR profiles and employment | EmployeeProfile, EmploymentPeriod, EmploymentPlacement, StaffPhoto, StaffTeam, StaffTeamMember, EmployeeContract, EmployeeContractVersion |
| Staff scheduling, attendance and leave | ShiftTemplate, EmployeeShift, EmployeeAttendanceEvent, EmployeeAttendanceCorrection, AttendanceSettings, LeaveType, LeaveAllowance, LeaveRequest |
| Payroll and HR presentation | PayrollSettings, PayrollPeriod, PayrollSlip, PayrollSlipLine, StaffScreenSettings |
| Member care and notifications | MemberFollowUp, MemberHealthProfile, MemberPhoto, MemberNotification, StaffNotificationRead, StaffNotificationPreference, NotificationSettings |
| Product catalog and inventory | ProductUnit, ProductCategory, Product, ProductUnitOption, ProductBarcode, ProductImage, ProductStock, StockMovement |
| POS and held-order recovery | PosSale, PosSaleAttemptVoid, PosHeldOrder |
| WhatsApp | WhatsappTemplate, WhatsappSettings, WhatsappAccount, WhatsappSessionEntry, WhatsappConsent, WhatsappMessage, WhatsappAutomation |
| Services and bookings | ServiceCategory, Service, ServiceBranchPrice, PlanServiceInclusion, SubscriptionServiceBalance, ServiceUse, ServiceSettings, ServiceSpecialist, ServiceBooking, ServiceSale |
| Expenses and procurement | ExpenseCategory, ExpenseSettings, Expense, Supplier, Purchase, PurchaseLine, StockTransfer, StockTransferLine |
| Durable events and workers | OutboxEvent, OutboxConsumerDelivery, ConsumerInbox, WorkerHeartbeat |

**Environment boundary:** model/migration presence on main does not prove that production has the same schema. The 29 December audit snapshot recorded 93 production migrations applied through EXP-01 and INV-01 unapplied. Re-check production migration metadata before any release decision; this document authorizes no migration.

- PostgreSQL is the operational source of persisted state; Prisma Client is generated from `prisma/schema.prisma`.
- One organization with multiple branches; no `tenant_id` and no PostgreSQL RLS in this version. Branch isolation is enforced by backend permission/scope checks.
- Monetary columns use PostgreSQL `NUMERIC/DECIMAL`; amounts are grouped by currency. Never sum unlike currencies.
- Journal entries/lines, issued invoices/lines, credit notes/lines, payment allocations, access decisions and audit logs are protected from mutation/deletion by SQL triggers where specified.
- Journal posting must use `LedgerService`. Corrections use reversing entries rather than rewriting posted journal rows.
- FK `ON UPDATE CASCADE` is present in generated migration constraints; delete behavior is stated per relation below.

## 2. Model and table inventory

| Prisma model | Physical table | Primary key / identity | Declared unique/index constraints |
|---|---|---|---|
| `Branch` | `branches` | `id        String   @id @default(uuid()) @db.Uuid` | — |
| `BranchCounter` | `branch_counters` | `@@id([branchId, kind])` | `@@id([branchId, kind])` |
| `User` | `users` | `id           String     @id @default(uuid()) @db.Uuid` | — |
| `StaffAssignment` | `staff_assignments` | `id        String    @id @default(uuid()) @db.Uuid` | `@@unique([userId, branchId, role])`<br>`@@index([branchId])` |
| `RefreshToken` | `refresh_tokens` | `id        String        @id @default(uuid()) @db.Uuid` | `@@index([familyId])`<br>`@@index([userId])` |
| `OtpChallenge` | `otp_challenges` | `id         String    @id @default(uuid()) @db.Uuid` | `@@index([phone, createdAt])` |
| `IdempotencyKey` | `idempotency_keys` | `id             String   @id @default(uuid()) @db.Uuid` | `@@unique([actorId, key])` |
| `Member` | `members` | `id                    String       @id @default(uuid()) @db.Uuid` | `@@index([homeBranchId])`<br>`@@index([fullName])` |
| `Lead` | `leads` | `id                String     @id @default(uuid()) @db.Uuid` | `@@index([branchId, status])`<br>`@@index([nextFollowUpAt])` |
| `LeadFollowUp` | `lead_follow_ups` | `id          String   @id @default(uuid()) @db.Uuid` | `@@index([leadId])` |
| `Plan` | `plans` | `id            String       @id @default(uuid()) @db.Uuid` | `@@unique([branchId, name])` |
| `PlanBranch` | `plan_branches` | `@@id([planId, branchId])` | `@@id([planId, branchId])` |
| `Subscription` | `subscriptions` | `id                String             @id @default(uuid()) @db.Uuid` | `@@index([memberId, status, endDate])`<br>`@@index([soldAtBranchId])` |
| `SubscriptionFreeze` | `subscription_freezes` | `id             String    @id @default(uuid()) @db.Uuid` | `@@index([subscriptionId])` |
| `LedgerAccount` | `ledger_accounts` | `code String      @id` | — |
| `JournalEntry` | `journal_entries` | `id           String   @id @default(uuid()) @db.Uuid` | `@@index([branchId, postedAt])`<br>`@@index([sourceType, sourceId])` |
| `JournalLine` | `journal_lines` | `id          String  @id @default(uuid()) @db.Uuid` | `@@index([entryId])`<br>`@@index([accountCode, memberId])` |
| `CashSession` | `cash_sessions` | `id            String    @id @default(uuid()) @db.Uuid` | `@@unique([branchId, openMarker])` |
| `Invoice` | `invoices` | `id             String        @id @default(uuid()) @db.Uuid` | `@@index([branchId, issueDate])`<br>`@@index([memberId, issueDate])` |
| `InvoiceLine` | `invoice_lines` | `id             String          @id @default(uuid()) @db.Uuid` | `@@unique([invoiceId, lineNo])`<br>`@@index([subscriptionId])` |
| `CreditNote` | `credit_notes` | `id             String   @id @default(uuid()) @db.Uuid` | `@@index([invoiceId, createdAt])` |
| `CreditNoteLine` | `credit_note_lines` | `id            String      @id @default(uuid()) @db.Uuid` | `@@unique([creditNoteId, invoiceLineId])`<br>`@@index([invoiceLineId])` |
| `PaymentAllocation` | `payment_allocations` | `id          String    @id @default(uuid()) @db.Uuid` | `@@index([paymentId, reversedAt])`<br>`@@index([invoiceId, reversedAt])` |
| `Payment` | `payments` | `id             String        @id @default(uuid()) @db.Uuid` | `@@index([branchId, paidAt])`<br>`@@index([memberId])` |
| `AccessDecision` | `access_decisions` | `id             String        @id @default(uuid()) @db.Uuid` | `@@index([branchId, decidedAt])`<br>`@@index([memberId, decidedAt])` |
| `UsedQrNonce` | `used_qr_nonces` | `nonce     String   @id` | — |
| `AuditLog` | `audit_logs` | `id          String   @id @default(uuid()) @db.Uuid` | `@@index([entity, entityId])`<br>`@@index([createdAt])` |

The historical model inventory above reflects its earlier baseline and is not exhaustive for current main. The following infrastructure tables are not conventional business aggregates: `OtpChallenge`, `IdempotencyKey`, `UsedQrNonce`, and `BranchCounter`.

## 3. Foreign-key relationship inventory

The FK column and target key are shown explicitly. For optional relations, the child FK is nullable. A collection on the parent side represents zero-to-many child rows; the child relation cardinality indicates whether each child must reference one parent or may reference zero/one.

| Child relation | Parent model | FK → referenced key | Child-to-parent cardinality | ON DELETE |
|---|---|---|---|---|
| `BranchCounter.branch` | `Branch` | `branchId` → `id` | 1 | Restrict |
| `StaffAssignment.user` | `User` | `userId` → `id` | 1 | Cascade |
| `StaffAssignment.branch` | `Branch` | `branchId` → `id` | 0..1 | Restrict |
| `RefreshToken.user` | `User` | `userId` → `id` | 1 | Cascade |
| `Member.user` | `User` | `userId` → `id` | 0..1 | SetNull |
| `Member.homeBranch` | `Branch` | `homeBranchId` → `id` | 1 | Restrict |
| `Lead.branch` | `Branch` | `branchId` → `id` | 1 | Restrict |
| `Lead.convertedMember` | `Member` | `convertedMemberId` → `id` | 0..1 | Restrict |
| `LeadFollowUp.lead` | `Lead` | `leadId` → `id` | 1 | Cascade |
| `Plan.branch` | `Branch` | `branchId` → `id` | 0..1 | Restrict |
| `PlanBranch.plan` | `Plan` | `planId` → `id` | 1 | Cascade |
| `PlanBranch.branch` | `Branch` | `branchId` → `id` | 1 | Restrict |
| `Subscription.member` | `Member` | `memberId` → `id` | 1 | Restrict |
| `Subscription.plan` | `Plan` | `planId` → `id` | 1 | Restrict |
| `Subscription.soldAtBranch` | `Branch` | `soldAtBranchId` → `id` | 1 | Restrict |
| `SubscriptionFreeze.subscription` | `Subscription` | `subscriptionId` → `id` | 1 | Restrict |
| `JournalEntry.branch` | `Branch` | `branchId` → `id` | 1 | Restrict |
| `JournalEntry.reversalOf` | `JournalEntry` | `reversalOfId` → `id` | 0..1 | Restrict |
| `JournalLine.entry` | `JournalEntry` | `entryId` → `id` | 1 | Restrict |
| `JournalLine.account` | `LedgerAccount` | `accountCode` → `code` | 1 | Restrict |
| `JournalLine.member` | `Member` | `memberId` → `id` | 0..1 | Restrict |
| `CashSession.branch` | `Branch` | `branchId` → `id` | 1 | Restrict |
| `Invoice.branch` | `Branch` | `branchId` → `id` | 1 | Restrict |
| `Invoice.member` | `Member` | `memberId` → `id` | 1 | Restrict |
| `Invoice.journalEntry` | `JournalEntry` | `journalEntryId` → `id` | 1 | Restrict |
| `InvoiceLine.invoice` | `Invoice` | `invoiceId` → `id` | 1 | Restrict |
| `InvoiceLine.subscription` | `Subscription` | `subscriptionId` → `id` | 0..1 | Restrict |
| `InvoiceLine.account` | `LedgerAccount` | `revenueAccount` → `code` | 1 | Restrict |
| `CreditNote.invoice` | `Invoice` | `invoiceId` → `id` | 1 | Restrict |
| `CreditNote.journalEntry` | `JournalEntry` | `journalEntryId` → `id` | 1 | Restrict |
| `CreditNoteLine.creditNote` | `CreditNote` | `creditNoteId` → `id` | 1 | Restrict |
| `CreditNoteLine.invoiceLine` | `InvoiceLine` | `invoiceLineId` → `id` | 1 | Restrict |
| `PaymentAllocation.payment` | `Payment` | `paymentId` → `id` | 1 | Restrict |
| `PaymentAllocation.invoice` | `Invoice` | `invoiceId` → `id` | 1 | Restrict |
| `Payment.member` | `Member` | `memberId` → `id` | 1 | Restrict |
| `Payment.subscription` | `Subscription` | `subscriptionId` → `id` | 0..1 | Restrict |
| `Payment.branch` | `Branch` | `branchId` → `id` | 1 | Restrict |
| `Payment.cashSession` | `CashSession` | `cashSessionId` → `id` | 0..1 | Restrict |
| `Payment.refundOf` | `Payment` | `refundOfId` → `id` | 0..1 | Restrict |
| `AccessDecision.branch` | `Branch` | `branchId` → `id` | 1 | Restrict |
| `AccessDecision.member` | `Member` | `memberId` → `id` | 0..1 | Restrict |
| `AccessDecision.subscription` | `Subscription` | `subscriptionId` → `id` | 0..1 | Restrict |
| `AuditLog.actor` | `User` | `actorUserId` → `id` | 0..1 | SetNull |

**Relationship interpretation and domain rules**

- `Branch → Member`: one branch has many members; each member has exactly one home branch. Member home branch is not a substitute for the branch where a payment, subscription sale, or access decision occurred.
- `User ↔ Member`: a member may have zero/one linked user; `Member.userId` is unique. Deleting a User sets the member link to null.
- `User → StaffAssignment`: one user may have many role/branch assignments. The unique tuple is `(userId, branchId, role)`; a null branch assignment is used for organization-wide OWNER scope.
- `Plan ↔ Branch`: `Plan.branchId` optionally scopes a plan to one branch; `PlanBranch` is the explicit many-to-many allow-list for selected branches.
- `Member → Subscription`: one member may own many subscriptions; each subscription references exactly one member, plan and sold-at branch. Snapshot fields on Subscription preserve sold terms.
- `Payment → Payment`: `refundOfId` is an optional self-reference; one original payment may have many refunds, each refund points to at most one original.
- `JournalEntry → JournalEntry`: optional one-to-one reversal link because `reversalOfId` is unique; an entry can have at most one direct reversal through this relation.
- `Payment ↔ Invoice`: many-to-many is represented by `PaymentAllocation`, with amount/currency/member consistency enforced in SQL/application validation.
- `Invoice → CreditNote`: one invoice may have multiple credit notes; each credit note belongs to one invoice and has one journal entry.
- `CreditNoteLine`: each line belongs to one credit note and one invoice line; unique pair prevents duplicate credit-note allocation for the same source line.
- `AccessDecision` may refer to a member and subscription, but both are nullable to retain denied/unknown-member attempts. The branch is required.
- `AuditLog.actorUserId` is nullable; deletion of a user preserves audit history and nulls the actor link.

## 4. SQL-only checks, triggers and immutable records

### Operations / ledger migration

From `20261204180000_operations_finance/migration.sql`:

- Check: journal line debit and credit are non-negative and exactly one side is positive.
- Check: payment amount is positive.
- Check: subscription end date is not before start date.
- Check: subscription price is non-negative and not greater than list price.
- Check: remaining session count is null (unlimited) or non-negative.
- Check: cash-session open marker is null or the literal `OPEN`.
- Trigger/function `forbid_change()` protects `journal_entries`, `journal_lines`, `audit_logs`, and `access_decisions` from UPDATE/DELETE.
- Deferred journal validation functions enforce that an entry has lines and balances (debit equals credit) at transaction completion.

### Invoice / credit-note / allocation migration

From `20261205120000_invoices_credit_notes_allocations/migration.sql`:

- Invoice header totals and date range are checked; due date cannot precede issue date.
- Invoice line amount/quantity and subscription-line consistency checks are present.
- Credit-note total and credit-note line amount must be positive.
- Payment allocation amount must be positive; reversal metadata must satisfy its check.
- Triggers protect issued invoices, invoice lines, credit notes, credit-note lines and payment allocations from mutation/deletion.
- Allocation validation runs on insert; payment refund validation prevents refunding allocated value; credit-note line validation limits crediting against source invoice lines; header/aggregate consistency validation runs in SQL.

The database migrations, not only Prisma schema, are therefore part of the authoritative data model. Do not recreate these rules only in DTO validation.

## 5. Important uniqueness and index intent

| Area | Constraint / index | Purpose |
|---|---|---|
| Identity | unique User phone/email; unique Member phone/member number; unique optional Member.userId | prevent duplicate identity/member account links |
| Staff | unique `(user_id, branch_id, role)`; branch index | stable assignments and branch lookups |
| Membership | unique plan branch/name; index Subscription(member,status,endDate); index sold-at branch | plan uniqueness and entitlement/expiry queries |
| Finance | unique payment receipt and journalEntry link; unique invoice number and journalEntry link; unique credit note number and journalEntry link | one durable receipt/document per posting |
| Cash | unique `(branch_id, open_marker)` | at most one open cash session per branch via OPEN marker |
| Ledger | JournalEntry(branchId,postedAt), sourceType/sourceId; JournalLine(entryId), accountCode/memberId | branch ledger reports, source tracing, statement lookups |
| Allocations | indexes on payment/reversedAt and invoice/reversedAt | active allocation and reversal queries |
| Access | indexes on branch/decidedAt and member/decidedAt; primary key on used nonce | branch/member history and QR replay protection |
| Audit | indexes on entity/entityId and createdAt | entity audit lookup and chronological review |

## 6. Inverse relations and models without outgoing foreign keys

The following Prisma relation fields are inverse navigation properties. They do not declare a separate FK column; the FK is owned by the paired child relation listed in section 3:
- `JournalEntry.reversedBy` is the inverse of `JournalEntry.reversalOf` (`reversalOfId` is the actual unique FK).
- `Payment.refunds` is the inverse of `Payment.refundOf` (`refundOfId` is the actual FK).

The following models intentionally have no outgoing Prisma relation/FK in the current schema:
- `OtpChallenge`: keyed by phone and creation time; challenge lifecycle is independent of User FK.
- `IdempotencyKey`: actor ID is stored as request actor metadata, not a declared FK; uniqueness is actor/key.
- `UsedQrNonce`: nonce primary key; expiry/cleanup is operational lifecycle, not an FK.
- `LedgerAccount`: referenced by journal/invoice lines through account code; seeded fixed chart of accounts.
- Any `createdById` metadata fields without `@relation` are audit attribution metadata only and must not be assumed to enforce referential integrity.

## 7. Migration and schema change rules

1. Update Prisma schema and migration SQL in the same PR; CI must validate a clean PostgreSQL migration and schema/migration parity.
2. For every new FK specify nullable/required cardinality, `ON DELETE`, index needs, uniqueness, and branch-scope behavior.
3. Never delete or rewrite financial/audit/access history to make a migration easier. Use reversing entries or explicit archival policy.
4. Do not change decimal precision, currency semantics, or journal immutability without accounting review, migration rehearsal, and rollback/recovery plan.
5. Production migrations are not authorized by documentation work. Render's start command currently runs `prisma migrate deploy`; production deployment therefore requires a verified backup/restore path and release approval.
6. Do not add `tenant_id` or RLS to this operational database as part of SaaS preparation. The future SaaS control plane remains separate.

## 8. Known limitations / follow-up

- This document records current relational constraints. It does not define future scheduling, POS, inventory, HR, device or SaaS tables.
- `createdById` fields in several operational records are not FKs; consider whether audit attribution should remain a snapshot ID or become a constrained relation in a separately reviewed migration.
- Verify cleanup/retention policy for OTP challenges, idempotency keys and used QR nonces before high-volume production use.
- Keep the database relationship map synchronized with every migration and model change.
