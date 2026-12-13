# MEM-PKG-04 — Membership Policy

**Feature ID:** MEM-PKG-04  
**Domain:** Memberships  
**Repository:** `amer7422-code/arimasgym` only  
**Baseline:** `main @ 97ba122133febdca19592998ee1c40845be97ee8`  
**Status:** Product scope and the eight implementation recommendations in §8 are owner-approved (2026-12-13); unresolved sub-decisions follow the optional-configuration rule in §8.4.  
**Driver:** ChatGPT  
**Reviewer:** ChatGPT is the designated exact-head reviewer/integrator under AGENTS.md; author self-approval remains prohibited.  
**Related work:** Existing subscription lifecycle and entitlements modules; current staff RBAC; central AuditService; central Notifications/Event infrastructure.  
**Excluded proposals:** Membership Policy Evaluation & Decision Transparency and Membership Policy Dependencies Management were explicitly rejected and are not requirements.

## 1. Outcome

Deliver a configurable Membership Policy capability inside the existing ARIMAS GYM modular monolith. It must let authorized staff define, review, approve, version, schedule, apply, monitor and report membership policies without duplicating subscription, access, audit, notification, finance or backup systems.

The package is one organization's multi-branch operational domain. It is not a SaaS tenant feature.

## 2. Owner-approved product scope

The owner approved the MEM-PKG-04 feature set in the conversation on 13 December 2026. The approved areas are:

1. Policy engine and policy definitions.
2. Terms and conditions.
3. Eligibility rules.
4. Restrictions and limitations.
5. Compliance and enforcement.
6. Exceptions and overrides.
7. Conflict resolution and priorities.
8. Scheduling and lifecycle.
9. Simulation and testing.
10. Change management and version comparison.
11. Audit and compliance reports.
12. Templates and cloning.
13. Automation.
14. Notifications, alerts and recipient preferences.
15. Access control and API/integration.
16. Performance and scalability.
17. Backup, recovery, monitoring and health.
18. Documentation and contextual help.
19. AI assistance.
20. Arabic/English localization.
21. Privacy, security, archiving and retention.
22. Usage tracking, limits, quotas and analytics.
23. Data import/export.
24. Approval delegation, workflow, escalation, rejection/resubmission, history, notifications, dashboard, performance analytics, security/integrity, API/integration, backup/recovery and monitoring/health.

All properties and sub-features in this package are to be configurable and independently activatable/deactivatable by authorized users, with OWNER retaining final control.

## 3. Non-negotiable constraints

- Preserve NestJS, Prisma, PostgreSQL and the current modular-monolith boundaries.
- Do not add tenants, tenant IDs, RLS or SaaS billing.
- The backend is authoritative; no UI-only authorization.
- Enforce branch scope on every branch-owned policy, approval, report and mutation.
- Reuse the central Identity & Access Control, AuditService, Notifications, Health/Monitoring and backup facilities. Do not create parallel systems.
- Financial effects, if a future policy explicitly has one, must use the existing Finance/LedgerService path only. No direct ledger writes or parallel financial records.
- Posted financial records remain immutable.
- Every sensitive mutation needs authorization, validation, idempotency where appropriate, audit and tests.
- Policy features default to inert/off until their implementation is complete and explicitly configured. A disabled optional capability must not silently execute.
- Security, authorization, data integrity, mandatory audit and platform safety controls cannot be disabled by a feature toggle.
- A policy approval does not itself imply activation. Activation is a separate authorized lifecycle transition.
- Policy changes do not retroactively alter existing subscriptions unless a separately authorized and explicitly approved change path says so.
- Simulation must be side-effect free.
- AI is advisory: it cannot approve or activate policies, change permissions, grant access or post financial transactions.
- Do not introduce a generic rules language or arbitrary executable expressions without a reviewed typed contract.
- **Unresolved-decision rule (owner direction, 2026-12-13):** Any product option or behavior not yet decided by the owner must remain optional/configurable, not be silently hard-coded as a mandatory product rule. OWNER controls whether the option is enabled and its supported value. If an unresolved choice is required for safe execution, the dependent capability remains disabled until OWNER explicitly configures it. This rule never makes mandatory security, authorization, audit, privacy, data-integrity or safe-failure controls optional.

## 4. Current verified repository baseline

At the inspected main commit:

- Existing subscription behavior lives under `src/subscriptions/`.
- Existing plan and subscription lifecycle is implemented; the current subscription model stores sold-time snapshots such as price, currency, access and allowed branches.
- Existing access decisions are handled by the attendance/entitlements path; Membership Policy must integrate through an explicit domain contract, not write those tables directly.
- Staff permissions are fixed role-to-permission mappings in `src/common/permissions.ts`; there are no custom roles in the current release.
- OWNER receives all current permissions. Branch scope is independently enforced by `src/auth/staff-scope.ts`.
- `AuditService` is centralized and append-only.
- The repository tree has no existing MembershipPolicy model/module and no general feature-flag service on main.
- The current source of truth is `prisma/schema.prisma` plus migrations, implementation, tests and OpenAPI. The existing feature catalog has an older baseline and must be reconciled before it is updated.

These are repository observations, not claims that MEM-PKG-04 is implemented.

## 5. Proposed delivery sequence

### Slice 0 — Contract and safety decisions
- Record approved product scope, boundaries, domain ownership, API contract, data classification, branch semantics, authorization, lifecycle transitions and failure behavior.
- Apply §8.4 to every unresolved option before dependent implementation.
- Reconcile dependencies and open PRs before touching shared maps.

### Slice 1 — Policy registry and safe configuration
- Establish policy identity, typed policy kinds, versioned immutable definitions and controlled draft editing.
- Establish per-capability configuration only when each corresponding capability has a real implemented workflow.
- New optional behavior remains disabled until configured.
- Do not alter subscription eligibility, entitlements, check-in or access outcomes in this slice.

**Implementation recorded on the feature branch:** OWNER-only registry API and React workspace, organization/branch-scoped drafts, schema-v1 descriptive JSON validation, immutable version snapshots and history retrieval, read-only field-level version comparison, compare-and-swap version creation, central AuditService events, and database-level version immutability. This is registry/version foundation only; approval, activation, evaluation and feature toggles are not implemented.

### Slice 2 — Lifecycle and approvals
- Implement Draft, Under Review, Approved, Scheduled, Active, Suspended, Expired and Archived transitions.
- Implement approval requests, stage routing, optional sequential/parallel routing, optional quorum rules, delegation, escalation, rejection and resubmission.
- Separation-of-duties is an owner-configurable option; do not infer its enabled state. When enabled, self-approval is prohibited and enforced server-side.
- Optional approval modes remain unset/off until configured. No approval workflow may run with incomplete required configuration.
- Approval and activation remain distinct.

### Slice 3 — Evaluation and operational integrations
- Implement typed eligibility/restriction evaluation and integration with Memberships and Access & Attendance only after the exact precedence, fallback, cache and failure semantics are approved.
- No direct cross-module writes.
- Add exception and conflict resolution with traceable decisions.
- No access behavior changes until the access-domain contract and tests pass.

### Slice 4 — Management, observability and intelligence
- Templates, cloning, optional scheduling, simulation, change management, audit reports, dashboard, analytics, notifications, import/export, help, localization and advisory AI.
- Scheduling options such as timezone source, pause/resume and overlap handling are independently configurable. A scheduling mode that needs an unset choice remains disabled; unresolved overlaps must not be silently applied.
- Monitoring, backup and recovery reuse central platform services.

### Slice 5 — Acceptance and release readiness
- Exact-head review under AGENTS.md; no author self-approval.
- Migrations rehearsed on disposable PostgreSQL and schema/migration parity checked.
- Unit, integration, E2E, authorization, branch-isolation, concurrency, idempotency, rollback and OpenAPI checks.
- Production migration, configuration and deployment remain separately gated.

## 6. Domain ownership and integration rules

| Concern | Owner / integration |
|---|---|
| Policy definitions, versions, lifecycle, approvals | Membership Policy module |
| Members and member categories | Members module owns member identity/data |
| Plans and sold subscriptions | Subscriptions module owns plans and subscription records |
| Eligibility/entitlement/access decisions | Existing Entitlements and Access & Attendance contracts |
| Staff identity, role, permissions and branch scope | Existing Identity & Access Control |
| Audit | Central AuditService only |
| Notifications | Central Notifications/Event infrastructure only |
| Financial posting | Finance/LedgerService only |
| Health and operational monitoring | Central Health/Monitoring |
| Backup and recovery | Central backup strategy |

No domain may write another domain's tables directly. Cross-domain reads/writes use the approved application-service or event contracts.

## 7. Feature configuration model — proposal

- Each implemented optional capability has a stable feature key, an explicit enabled state, validated configuration and an owner-controlled update path.
- Configuration is persisted and audited; no hidden environment-only switch is the source of business truth.
- Defaults are disabled until the capability is fully implemented and accepted.
- Configuration changes are atomic and idempotent where applicable.
- OWNER retains final control. Any future delegated configuration permission must be granted through the existing approved permission mechanism; this package must not silently invent custom-role support.
- Mandatory security, audit, data integrity and safety invariants are not toggleable.
- A feature cannot be enabled unless its required dependencies and acceptance status are satisfied.
- Unknown keys and unsupported configuration versions are rejected, not silently accepted.

This section is a design proposal, not permission to create a generic feature-flag platform.

## 8. Owner-approved implementation contracts (2026-12-13)

The owner explicitly approved all eight recommendations in this section. They are binding implementation constraints, subject to §8.4. Approval does not authorize production changes, deployment or production-data access.

1. **Initial authorization model — APPROVED:** OWNER-only policy creation, configuration and approval for the initial release. No non-OWNER review-only or delegated policy capability is included until granular policy permissions are separately defined and approved.
2. **Branch scope — APPROVED:** organization-wide policies use `branchId = null`; branch-specific policies require a branch ID. Every read and mutation must enforce the existing staff branch-scope contract. Under the OWNER-only initial authorization model, branch managers cannot create or review policies in the first release.
3. **Policy definition storage — APPROVED:** typed relational fields for policy identity, type, scope and lifecycle, plus immutable version records containing JSON definitions validated against a versioned allow-listed schema. Arbitrary executable expressions are prohibited.
4. **Approval semantics — PARTIALLY SPECIFIED:** `Approved` does not mean `Active`; activation is a separate authorized transition. The owner-configurable options and unset behavior are defined in §8.4. No approval workflow is enabled until required options are explicitly configured.
5. **Evaluation failure behavior — APPROVED:** when an enabled policy cannot be evaluated, fail safely: do not grant new entitlement/access and surface an operational error; never silently bypass the policy. This applies to check-in and subscription-sale evaluation paths. Evaluation is out of scope for Slice 1.
6. **Existing subscriptions — APPROVED:** policies apply to new subscriptions by default. Existing subscriptions are not retroactively changed; any update requires an explicit approved migration/update path and preserves sold-time snapshots.
7. **Feature toggles — APPROVED:** use per-capability activation, disabled by default until each capability is implemented, accepted and configured. A package-wide switch is not the business activation model. Security, mandatory audit, data integrity and safe-failure controls are never toggleable.
8. **Retention/privacy — APPROVED:** reuse central retention and backup policies; preserve approval/audit history and legal/operational records; deletion or anonymization follows the central rights-request and lawful-exception workflow. No policy-specific retention duration is introduced.

### 8.4 Owner direction: unresolved decisions remain optional/configurable

This is the controlling rule for unresolved product decisions. It records the owner's instruction on 2026-12-13; it does not select a hidden default or authorize sensitive implementation beyond the approved scope.

| Unresolved area | Configurable option(s) | Safe behavior while unset |
|---|---|---|
| Separation of duties (SoD) | OWNER may enable or disable the optional SoD policy, subject to mandatory security controls and any applicable legal requirements. | Approval workflow stays disabled until OWNER explicitly chooses the setting. If enabled, creator self-approval is blocked. |
| Approval routing | OWNER may select sequential, parallel or a configured combination where supported. | No approval route is executable until a route is explicitly configured. |
| Approval quorum | OWNER may configure required approver count/threshold and eligible approver groups within approved permissions. | No approval decision is finalized without a configured quorum. |
| Delegation | OWNER may enable/disable delegation and configure eligible delegates, scope and duration. | Delegation is unavailable until configured; it cannot bypass OWNER's final authority or mandatory approval stages. |
| Escalation | OWNER may enable/disable escalation and configure timers, levels and recipients. | No escalation timer or recipient is assumed. An overdue item remains pending and visible. |
| Scheduling timezone | OWNER may select the applicable organization/branch timezone source and policy-level override behavior. | Scheduled activation is unavailable until a valid timezone source is configured. |
| Pause/resume | OWNER may enable/disable pause and resume transitions and configure permitted actors/conditions. | Pause/resume transitions are unavailable until enabled and configured. |
| Schedule overlap | OWNER may choose supported overlap handling (for example reject, require manual resolution, or apply a configured priority rule). | Conflicting schedules are blocked from activation; no implicit winner is chosen. |
| Other undecided policy options | Define each as a separately keyed, validated, auditable owner setting when its capability is designed. | Capability remains off when an unset value is necessary for safe or deterministic execution. |

All such settings must be validated, versioned where they affect policy behavior, audited, branch-scoped where applicable and enforced by the backend. The UI may expose only options supported by a completed implementation. OWNER may leave an optional capability disabled.

**Non-optional invariants:** authentication, authorization, branch isolation, mandatory audit, immutable posted financial records, privacy protections, data integrity, safe failure and required legal/platform safeguards cannot be disabled through this rule.

## 9. Explicit exclusions

- Rejected: Membership Policy Evaluation & Decision Transparency.
- Rejected: Membership Policy Dependencies Management.
- No tenant/SaaS features.
- No parallel RBAC, audit, notifications, monitoring, backup or ledger.
- No AI autonomous approvals or high-impact actions.
- No unreviewed arbitrary rules engine.
- No retroactive mutation of active subscriptions by default.

## 10. Acceptance principles

A feature is complete only when its API/UI workflow is real, permissions and branch scope are enforced in backend, persisted state is validated, audit and events are correct, errors are safe, tests prove positive and negative behavior, OpenAPI is synchronized, and documentation reflects actual implementation. A schema, route, UI placeholder or green build alone is insufficient.
