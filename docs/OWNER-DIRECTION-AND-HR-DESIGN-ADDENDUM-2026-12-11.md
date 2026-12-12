# ARIMAS GYM — Owner Direction and HR Design Addendum

**Document ID:** OWNER-DIRECTION-2026-12-11  
**Date:** 11 December 2026  
**Repository:** `amer7422-code/arimasgym`  
**Reference baseline:** `main` at `d2a983b697b856258085cda7325f71b6ee9ece4c`  
**Status:** Owner direction and design record; not an implementation claim and not a replacement for the canonical Master Specification.

> This addendum records the latest owner-approved product principles and HR design decisions discussed on 11 December 2026. It deliberately separates verified repository facts, accepted design decisions, and future aspirations. The code, Prisma schema, migrations, tests and current API remain the source of truth for implementation status.

---

## 1. Authority and how to read this document

Use this addendum together with:

- `MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md` — canonical engineering rules.
- `MAIN-RECONCILIATION-v1.2.1.md` — implementation evidence for a stated main baseline.
- `EXECUTION-BACKLOG-v1.2.1.md` — dependency-aware delivery tasks.
- `UI-002-DASHBOARD-INFORMATION-ARCHITECTURE.md` and the UI screen/action catalogs — dashboard direction and screen-level details.

If this addendum conflicts with a later verified implementation fact, update the reconciliation first. If it conflicts with an accepted architectural invariant, record and approve an ADR before changing the invariant.

### Evidence labels

- **Verified on main:** directly supported by files on the stated repository baseline.
- **Owner-approved direction:** a product or design decision explicitly accepted by the owner; it does not mean implemented.
- **Proposal / future aspiration:** a design candidate that still needs review and approval.
- **Needs verification:** implementation or contract details that must be inspected before execution.

## 2. Product principles

### 2.1 Core direction

**One Core – Modular Domains – Unified Experience – Contextual AI.**

ARIMAS GYM is one gym organization operating multiple branches. It is not a multi-tenant SaaS application. The operational core must remain independently useful and must not acquire tenant billing, tenant isolation or SaaS control-plane responsibilities.

The product should grow by extending the existing working core, not by replacing it without measured evidence.

### 2.2 Simplicity is a design requirement

**Owner-approved direction — 11 December 2026.**

The system must be simple and clear. Professional capability does not justify unnecessary complexity.

Apply these rules to every domain:

1. Prefer the smallest data model that safely represents the real business process.
2. Create a separate entity, service, screen or workflow only when it has a distinct responsibility or lifecycle.
3. Do not create duplicate ledgers, attendance systems, identity systems, settings systems or sources of truth.
4. Prefer one understandable workflow over several overlapping workflows.
5. Keep screens focused on the user's task; hide irrelevant actions and details.
6. Automate routine work, but keep sensitive financial, access and employment decisions under explicit authorization and review.
7. Prepare extension points only where a realistic future need is known; do not implement speculative infrastructure early.
8. Simplicity must not weaken security, auditability, financial correctness, data integrity or legal compliance.

For every proposed addition, answer: **What real problem does it solve? Can the same outcome be achieved more simply?**

### 2.3 Preserve the working core

- Keep the NestJS, Prisma and PostgreSQL modular-monolith foundation.
- Reuse current domain services and contracts when they are fit for purpose.
- Avoid broad rewrites and parallel implementations.
- Do not add a new frontend framework, service, queue, database or external provider merely for architectural fashion.
- Frontend and backend status must be verified against the current branch; a roadmap or draft PR is not proof that a capability is in `main`.

## 3. Repository facts at the reference baseline

The following are **verified on the stated main baseline**, not claims about every open pull request:

- The repository represents one organization with multiple branches; it is not the separate SaaS control-plane repository.
- The backend uses NestJS, Prisma and PostgreSQL.
- The current operational domains include identity/staff administration, branches, members, leads, plans/subscriptions, member check-in/access, finance, reports, audit and imports.
- The existing `StaffAssignment`/organization model is part of staff access and branch/role assignment. It is not a substitute for a complete employee lifecycle or HR record.
- The current attendance workflow is member check-in/access. It is not an employee time-clock system.
- Finance owns the central ledger path. Payroll must not create a second ledger or misuse member-payment records.
- The repository contains Outbox persistence and service primitives. A production dispatcher/worker must not be described as enabled on main unless its implementation is merged and verified.
- HR employee timekeeping and payroll are not complete implemented workflows on the reviewed baseline; their API, permissions, schema, screens and tests must be verified before any implementation claim.

Open or draft pull requests are proposals until merged. In particular, do not treat a React feature branch, an Outbox worker PR, or a documentation PR as part of main merely because it exists.

## 4. Target product structure

The target is a coherent role-aware workspace over the existing API:

1. **ARIMAS Core:** identity, authorization, organization, branches, settings, audit and integration boundaries.
2. **Business domains:** members and CRM; membership and sales; finance; access and attendance; classes and training; retail and inventory; staff and HR; reports and analytics.
3. **Shared workflow capabilities:** events, notifications, tasks and integrations, introduced only when the owning workflows are ready.
4. **Contextual AI:** role-aware and branch-aware assistance that respects the same server-side authorization as the user.

The dashboard should expose only real, permission-eligible workflows. Planned domains must not appear as active screens with dead buttons or placeholder actions.

### 4.1 Role workspaces

The future dashboard should adapt its overview and available actions to the user's role and authorized branch scope. Owner, branch manager, reception, accountant, trainer, HR and inventory roles should see the work relevant to them.

- Branch context must be visible.
- Branch selection should be resolved at sign-in where the approved authentication flow permits.
- Only an appropriately authorized owner-level user may change the active branch inside the application.
- Every backend read and write must still enforce branch scope; hiding a selector is not authorization.
- A dashboard metric is shown only when its API, scope, currency and calculation are reliable.

### 4.2 Shared member and staff identity surfaces

A member or employee profile should be the clear place to view the information relevant to that person, without duplicating data owned by other domains. A profile may link to subscriptions, visits, contracts, attendance, payments or other records, but each record remains owned by its domain.

## 5. HR — accepted decisions and design boundary

### 5.1 Accepted HR decisions

The following are **owner-approved design decisions from the HR discussions**, not implemented repository functionality.

#### HR-002E — Employment and placements

- Separate the employee's stable profile from an employment period, a branch/role placement and an employment contract.
- Re-employment creates a new employment period while retaining the employee profile and stable employee number.
- Preserve employment and placement history.
- Prevent disallowed overlapping primary placements.
- A job title is not a system permission.
- Employment changes follow a request/review/approval/application process where the change is sensitive.
- Changing employment terms or title does not automatically grant or revoke system access. System access remains managed through the existing identity/organization authorization path.

#### HR-002F — Contracts and compensation

- Contracts are distinct from employment periods and placements.
- An approved change to contract terms creates a new version; do not silently overwrite historical approved terms.
- Compensation may support monthly, daily, hourly, per-session, per-shift and commission arrangements where the business actually needs them.
- Allowances are identifiable compensation components.
- Commission rules must have a defined version and a traceable business source.
- Distinguish the person who made a sale from the person who collected its payment when the commission policy requires that distinction.
- Refunds and cancellations use documented reversals/adjustments, not deletion of earned records.
- Sensitive compensation data has separate access controls.
- Monetary values use exact decimal representation and retain their currency.
- All financial postings use the central `LedgerService`.

### 5.2 HR-002G status

The payroll, advances, deductions and settlements design was reviewed, but the proposed ten design decisions have **not yet been explicitly approved as a complete set**. They remain proposals until the owner approves them.

The intended simple workflow is:

1. Prepare a payroll period.
2. Calculate each employee's pay from the applicable approved contract, attendance and approved compensation items.
3. Review exceptions and corrections.
4. Approve the payroll run.
5. Post the financial effect through the central `LedgerService`.
6. Record actual disbursements and reconcile them.
7. Close the period without rewriting its approved history.

Advances, deductions, bonuses and final settlements should be represented only to the degree needed for their distinct lifecycle and audit requirements. Do not create a complex collection of tables before the real payroll rules, legal jurisdiction, currencies and payout workflow are confirmed.

### 5.3 HR minimum product scope

The proposed HR product should be delivered incrementally:

- Employee profile and employee number.
- Employment periods, placements and contract history.
- Employee attendance, shifts and leave.
- Compensation items and commissions.
- Payroll calculation, review, approval and disbursement.
- Advances and approved deductions.
- End-of-employment settlement and history.

No item above should be marked implemented until its data, backend service, API, permissions, UI and acceptance evidence exist.

### 5.4 Employee attendance and devices

Employee timekeeping must remain separate from member check-in and class attendance.

The future attendance design may accept:
- Staff-app check-in/out.
- Employee QR scan.
- Approved manual correction with an audit trail.
- Fingerprint device records.
- Future face/fingerprint terminals, subject to verified device contracts.

The owner has identified a ZKTeco K40 fingerprint attendance terminal as a hardware target and wants the architecture to remain open to future ZKTeco fingerprint/face devices. Exact protocols, export formats, connectivity, identity mapping and time synchronization are **needs verification**; do not claim that the K40 or any future device is integrated.

Employee QR/code direction:
- Generate a unique employee code and QR credential as part of employee creation.
- Store the credential reference with the employee profile and make it available in the staff app when that app exists.
- Allow the organization to hide or disable QR use when another approved attendance method is used.
- QR is an identifier/credential, not proof of identity by itself; apply server-side validation, replay protection and audit.
- Location-based attendance is optional and must be enabled by authorized configuration with role-aware enforcement. Do not collect location by default.

Biometric templates and face data require a separate privacy, security, retention and legal review. Do not store raw biometric templates in ordinary employee profile fields.

## 6. Finance and HR boundary

- Finance remains the owner of the chart of accounts, journal entries, posting, reversals and financial reporting.
- HR owns employee compensation inputs, payroll calculation and the payroll workflow.
- Payroll must not use the member `Payment` model as a generic employee payout mechanism.
- Payroll must not use member receivables for employee advances.
- All payroll financial postings must pass through the existing `LedgerService`.
- Any proposed employee dimension on journal lines must be evaluated against existing ledger reports, constraints, branch attribution and historical data before a schema change.
- Never silently change posted entries. Correct them through traceable reversal or adjustment.
- Do not decide tax, social-insurance, end-of-service or statutory deduction formulas until the applicable country, contract and effective legal policy are confirmed.

A separate HR ledger is explicitly not part of the target.

## 7. Permissions, audit and events

- Reuse the current identity, roles, branch assignments, permission guards, audit and event infrastructure where suitable.
- HR needs narrowly scoped permissions for employee profile, employment, attendance, leave, compensation, payroll review/approval, disbursement and settlement.
- Sensitive actions must be authorized by the backend and checked against organization/branch scope.
- Separate preparation, review, approval and payout where the risk warrants it; do not create approvals for trivial edits.
- Prevent self-approval for high-risk payroll and payout operations.
- Record who requested, changed, reviewed, approved, posted and paid a sensitive item.
- Use existing Audit/Outbox facilities where their contracts fit. An event being stored in an outbox is not proof that an external consumer received it.
- Avoid exposing full bank details, biometric data or unnecessary personal information in audit/event payloads.

## 8. AI direction

AI provider strategy is provider-agnostic. Product AI may be broad and contextual, but it must:

- Use the signed-in user's effective permissions and branch scope.
- Read and analyze first.
- Explain the data source and time range behind important conclusions.
- Avoid combining currencies or inventing missing data.
- Require explicit human authorization for financial, access, employment and other sensitive actions.
- Never bypass backend permissions or write directly to the database.
- Keep development agents and production-system changes review-controlled.

AI must not become a parallel source of truth or an autonomous finance/access operator.

## 9. Delivery and approval gates

Before each implementation stage:

1. Inspect the current main code and any relevant open PRs.
2. Confirm the real data model and migration state.
3. Review API request/response contracts.
4. Review permissions and branch scope.
5. Review audit, events and financial side effects.
6. Define tests and measurable acceptance criteria.
7. Implement only the approved stage.
8. Verify the result and update implementation-status documentation.

Do not start a later stage merely because an earlier design document exists. Do not run costly or destructive CI, database or deployment operations without explicit operational approval. Documentation updates do not authorize production changes.

## 10. HR decisions still requiring explicit approval

The following are not silently approved by this addendum:

- The complete HR-002G ten-decision package.
- Final payroll entity/table design and API contracts.
- Country-specific tax, social insurance and end-of-service formulas.
- Whether and how payroll cost is allocated across branches.
- The final employee attendance correction and approval rules.
- Device integration protocol and the exact K40/ZKTeco connection method.
- Biometric data storage, consent, retention and deletion policy.
- Final role-to-permission matrix for HR.

## 11. Next recommended work

The next project activity is a repository-wide architecture and implementation review, based on the actual current `main` and all relevant open pull requests. It should reconcile:

- Backend modules, services, controllers, DTOs and permissions.
- Prisma schema, migrations, constraints and financial models.
- Current frontend entry points, routes, screens and real actions.
- Existing UI/architecture documentation and overlapping draft PRs.
- Implemented, partial, planned, blocked and unverified capabilities.
- Dependencies and acceptance gates for the first implementation stages.

The review must produce one concise, evidence-based execution map. It must not trigger a rewrite, schema change, test run, deployment or PR merge by itself.

---

**Final rule:** Keep ARIMAS GYM understandable, secure and useful. Build the smallest correct version first, preserve what already works, and expand only when a real business need and an approved contract justify it.


## 12. One-team engineering and collaboration protocol

**Owner-approved direction — 11 December 2026.** ARIMAS GYM must be developed as one coordinated engineering team. Contributors may work in parallel, discuss ideas openly and challenge designs, but they must integrate their work against shared decisions and shared contracts. No developer should become isolated from the work of the others or unknowingly create a competing implementation.

### 12.1 One shared source of truth

- The current repository baseline, accepted architecture decisions, canonical domain maps, UI screen map, action catalog, API contracts and permission matrix are the shared references.
- Extend or correct the existing canonical documents; do not create parallel maps for the same subject.
- Every reference must clearly distinguish current verified implementation from approved target design and unapproved proposals.
- Before starting a task, each contributor checks the latest main baseline, relevant open PRs, linked issues and files already being changed by teammates.
- A PR or draft document is not part of the product baseline until it is merged; a merged change is not automatically proof of production deployment.

### 12.2 Parallel work without collisions

- Split work by bounded domain, feature or file ownership, with an identified integration owner for cross-domain work.
- Record the task, owner, branch, files/contracts affected, dependencies and acceptance criteria in the existing GitHub issue/PR workflow.
- Before editing shared files, announce the intended change and check whether another contributor is editing the same area. Prefer separate files or sequential integration when overlap is unavoidable.
- Do not independently redefine shared entities, endpoint names, permission codes, event payloads, navigation IDs or financial rules.
- Each contributor must keep their branch current with the agreed base using the repository's approved integration procedure; resolve conflicts with the owners of the affected domain rather than silently choosing one side.
- Keep PRs focused and reviewable. Describe what changed, what did not change, evidence, dependencies and any follow-up work.

### 12.3 Discuss, agree, then execute promptly

Use a short decision cycle rather than endless discussion:

1. **Idea:** state the user/business problem and the proposed outcome.
2. **Shared review:** relevant developers inspect the current code, data model, API, permissions, UI and dependencies; offer alternatives and identify risks.
3. **Agreement:** record the chosen option, rejected alternatives when material, owner approval where required, and acceptance criteria in the existing decision/issue/PR record. Use an ADR only when an architectural decision changes or establishes a lasting invariant.
4. **Immediate execution:** once the required agreement and approvals exist, the assigned contributor starts implementation without reopening settled questions. If new evidence invalidates the decision, pause only the affected part, explain the evidence and reconvene the relevant owners.
5. **Integration:** review the actual diff, verify contracts and permissions, resolve conflicts, run only authorized checks, and update the canonical status/evidence.

Agreement means the team has one explicit implementation direction; it does not remove the owner's approval rights for product scope, sensitive business rules, architecture invariants or operational actions.

### 12.4 Contract-first coordination

Before parallel frontend/backend work, agree the API request/response, error behavior, permission, branch scope, data ownership, side effects and acceptance tests. Backend remains authoritative. Frontend developers consume the agreed contract and must not invent endpoints or permission behavior. Cross-domain writes go through the owning domain's service/API rather than direct database manipulation.

### 12.5 Shared status and handoff

Every task/PR must communicate one clear status: `Proposed`, `Agreed`, `In progress`, `Blocked`, `In review`, `Verified`, or `Merged`. A handoff must state the last completed step, exact branch/PR/commit, files changed, unresolved decisions, blockers and the next action. Do not label work `Verified` without evidence or `Merged` before the merge exists.

### 12.6 Integration and release discipline

- A designated integrator/reviewer coordinates cross-domain changes and confirms that the combined result is coherent.
- Reviewers check both local correctness and compatibility with the shared system: contracts, permissions, branch scope, migrations, audit, financial invariants, UI navigation and tests.
- Do not merge conflicting PRs merely because each is individually mergeable. Reconcile overlapping files and dependencies first.
- Do not deploy, run cost-bearing workflows or change production state without the required explicit authorization.
- After integration, update the existing canonical maps and implementation status once, avoiding duplicate records and stale parallel documentation.

**Practical rule:** developers may think and build in parallel, but they must decide together at shared boundaries, communicate continuously, and integrate into one coherent ARIMAS product.
