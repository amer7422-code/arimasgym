# MEM-PKG-04 — Membership Policy

**Feature ID:** MEM-PKG-04  
**Domain:** Memberships  
**Repository:** `amer7422-code/arimasgym` only  
**Baseline:** `main @ 97ba122133febdca19592998ee1c40845be97ee8`  
**Status:** Owner-approved product scope; implementation contract and sensitive-domain gates remain explicit.  
**Driver:** ChatGPT  
**Independent reviewer:** Pending assignment / independent review  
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
- Resolve the owner decisions in Section 8 before sensitive implementation.
- Reconcile dependencies and open PRs before touching shared maps.

### Slice 1 — Policy registry and safe configuration
- Establish policy identity, typed policy kinds, versioned immutable definitions and controlled draft editing.
- Establish per-capability configuration only when each corresponding capability has a real implemented workflow.
- New optional behavior remains disabled until configured.
- Do not alter subscription eligibility, entitlements, check-in or access outcomes in this slice.

### Slice 2 — Lifecycle and approvals
- Implement Draft, Under Review, Approved, Scheduled, Active, Suspended, Expired and Archived transitions.
- Implement approval requests, stage routing, sequential/parallel decisions, delegation, escalation, rejection and resubmission.
- Prevent self-approval when separation of duties applies.
- Approval and activation remain distinct.

### Slice 3 — Evaluation and operational integrations
- Implement typed eligibility/restriction evaluation and integration with Memberships and Access & Attendance only after the exact precedence, fallback, cache and failure semantics are approved.
- No direct cross-module writes.
- Add exception and conflict resolution with traceable decisions.
- No access behavior changes until the access-domain contract and tests pass.

### Slice 4 — Management, observability and intelligence
- Templates, cloning, scheduling, simulation, change management, audit reports, dashboard, analytics, notifications, import/export, help, localization and advisory AI.
- Monitoring, backup and recovery reuse central platform services.

### Slice 5 — Acceptance and release readiness
- Independent exact-head review.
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

## 8. Owner decisions required before sensitive implementation

The product scope is approved, but these implementation contracts must be explicitly confirmed before implementing the corresponding sensitive paths:

1. **Initial authorization model:** proposed first slice: OWNER-only policy creation/configuration/approval until granular policy permissions are explicitly defined and implemented. Confirm whether any existing non-OWNER role should have review-only or delegated capabilities in the first release.
2. **Branch scope:** proposed rule: organization-wide policies have null branch scope; branch-specific policies require a branch ID and all reads/writes are limited by existing staff branch scope. Confirm whether a branch manager may create branch-scoped drafts or only review them.
3. **Policy definition storage:** proposed approach: typed relational policy fields for core identity/scope/lifecycle plus versioned JSON definition validated against a versioned, allow-listed schema. No executable expressions. Confirm or choose fully relational typed rule tables.
4. **Approval semantics:** approved status is not activation; policy activation requires a separate authorized transition. Self-approval is prohibited when separation-of-duties is enabled. Confirm the default separation-of-duties behavior and whether sequential/parallel quorum settings are owner-configurable from the first release.
5. **Evaluation failure behavior:** proposed fail-safe: if an enabled policy cannot be evaluated, deny any new entitlement/access grant and surface an operational error; do not silently bypass the policy. Confirm the desired behavior for check-in and subscription sale separately.
6. **Existing subscriptions:** proposed default: policies apply to new subscriptions only; changes to existing subscriptions require explicit migration/update approval and must preserve sold-time snapshots. Confirm.
7. **Feature toggles:** proposed defaults are disabled; toggles cannot disable security, mandatory audit, integrity checks or safe failure behavior. Confirm per-capability activation rather than a single package-wide switch.
8. **Retention/privacy:** use central retention and backup policies; preserve approval/audit history and legal/operational records; deletion/anonymization must follow the central rights-request and lawful-exception workflow. Confirm whether any policy-specific retention duration is required.

No access decision, security/authorization model, legal/privacy behavior or policy that affects money may be implemented by inference where the above decision is unresolved.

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
