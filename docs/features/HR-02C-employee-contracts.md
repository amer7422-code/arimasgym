# HR-02C — Employee contracts and immutable versions

**Status:** Owner-approved implementation contract (2026-12-16)  
**Branch:** `feat/hr-02c-employee-contracts`  
**Base dependency:** `feat/hr-02b-employment-history` / PR #217 (stacked; not merged)  
**Scope:** Backend persistence and API only. No UI, payroll, attendance, leave, or file storage.

## 1. Purpose and invariants

HR-02C adds employment contracts linked to the canonical `EmployeeProfile` and one `EmploymentPeriod`. Each substantive change creates a new immutable version. Approved versions remain historical evidence and are never rewritten or deleted. Contract data does not create payroll calculations, liabilities, payments, invoices, or ledger entries.

The implementation must preserve the existing modular monolith, one-organization/multi-branch model, current authentication and RBAC, central AuditService, and the single LedgerService write path.

## 2. Data model

### EmployeeContract

- UUID primary key.
- `employeeProfileId` and `employmentPeriodId`; a composite foreign key must guarantee that the selected period belongs to the same employee.
- Organization-unique `contractNumber`.
- `contractType`, lifecycle status, `currentVersion`, creator and timestamps.
- Optional one-time termination date/reason/actor metadata.
- Restrictive foreign keys; no hard delete.

### EmployeeContractVersion

- UUID primary key; unique `(contractId, version)`.
- Effective `startDate` and optional `endDate`.
- Employment type, terms snapshot and benefits snapshot.
- Optional compensation snapshot: type, amount (PostgreSQL NUMERIC/Prisma Decimal), currency (ISO-style 3-character code), and frequency. These fields are either all present or all absent; amount cannot be negative.
- Lifecycle status, creator, submitter, approver and timestamps.
- JSON snapshots are validated as bounded plain JSON objects/arrays; no file/blob payloads or secrets.
- An approved version's business fields and snapshots are immutable. Lifecycle transitions are controlled and audited. No version deletion.

The exact Prisma relation names and SQL constraint names must be consistent between schema and migration.

## 3. Temporal integrity

- Contract period must belong to the same employee profile as the contract.
- Every version date range must be contained within its parent `EmploymentPeriod`.
- `endDate` must be null or greater than/equal to `startDate`.
- Database triggers lock the parent employment period before validating a version write.
- A parent employment period cannot be shortened so that an existing contract version falls outside it.
- Concurrent version-number allocation and approval are serialized by locking the contract row and checking the expected current version.
- No overlapping currently effective approved versions for the same contract. Superseded versions remain readable historical snapshots; the transition that supersedes an approved version must be explicit and audited.
- No hard delete of a contract or version.

## 4. Lifecycle and API

Contract operations: create, list, get, create next draft version, submit version for review, approve version, read version history, and terminate contract.

Suggested endpoints:

- `POST /hr/contracts`
- `GET /hr/contracts`
- `GET /hr/contracts/:id`
- `GET /hr/contracts/:id/history`
- `POST /hr/contracts/:id/versions`
- `POST /hr/contracts/:id/versions/:versionId/submit`
- `POST /hr/contracts/:id/versions/:versionId/approve`
- `POST /hr/contracts/:id/terminate`

All endpoints use staff authentication, DTO validation, explicit permission decorators, and service-side authorization. No direct access to HR tables from other domains.

## 5. Permissions and compensation privacy

Contracts and compensation are organization-wide sensitive records. New permissions are ORG-level and OWNER-only by default; the owner may explicitly grant them through the existing RBAC settings:

- `hr.contracts.read`
- `hr.contracts.create`
- `hr.contracts.update`
- `hr.contracts.submit`
- `hr.contracts.approve`
- `hr.contracts.terminate`
- `hr.compensation.read`
- `hr.compensation.manage`

The API must omit compensation fields unless the caller holds `hr.compensation.read`. Because `benefitsSnapshot` and `termsSnapshot` are flexible JSON and may contain compensation under arbitrary keys or prose, both snapshots are also withheld without `hr.compensation.read`; this avoids relying on an incomplete key-name denylist. Supplying or changing compensation requires `hr.compensation.manage` (and the relevant contract create/update permission). Approval of a version containing compensation requires the approver to hold compensation-read permission. All permissions must be added to both the TypeScript registry and PostgreSQL `permission_catalog`; default grants remain OWNER-only.

## 6. Audit and privacy

Use the central `AuditService` inside the same database transaction as every sensitive mutation. Record actor, contract/version identifiers, action, lifecycle transition and non-sensitive metadata. Never write the compensation amount, full terms, or benefits payload into audit metadata. Compensation values are not returned without the dedicated read permission.

## 7. Explicit exclusions

- Payroll calculation, payroll periods, deductions, payslips or payouts.
- Any call to `LedgerService`, finance writes, invoice/payment creation or journal entries.
- Attendance, shifts, leave and device integration.
- UI/screens and mobile clients.
- Contract file uploads, signatures as binary artifacts, storage and downloads; defer to DATA-001 and its privacy/retention design.
- Automatic lifecycle scheduler; effective dates remain authoritative, with no hidden background activation or expiry job in this phase.

## 8. Verification and acceptance

- Clean PostgreSQL migration and Prisma schema/migration diff.
- FK integrity across employee, employment period and contract.
- Date containment and concurrent parent-period/version writes.
- Unique version numbering under concurrent requests.
- Draft editing, submit, approval, supersession and termination transition tests.
- Database-level immutable approved versions and no-delete guarantees.
- Compensation DTO validation, permission denial, response redaction and audit redaction.
- Branch/RBAC tests proving organization-level access cannot be obtained from branch-only assignments.
- Audit mutation and business mutation commit/rollback atomically.
- Explicit tests proving no Payroll/Ledger/Finance records are created.
- Unit, integration, E2E, typecheck, lint, build, Prisma migration/schema checks and full CI on the exact PR head.

## 9. Release boundaries

This work is stacked on HR-02B because PR #217 is still open and is a schema dependency. HR-02C must not merge ahead of HR-02B. No production migration, deployment, or merge is authorized by this contract approval. The owner retains those decisions.
