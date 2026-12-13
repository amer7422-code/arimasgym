# MEM-PKG-04 — Acceptance and Verification

**Feature:** Membership Policy  
**Baseline:** `main @ 97ba122133febdca19592998ee1c40845be97ee8`  
**Current disposition:** Slice 1 registry/version foundation implemented on the feature branch; CI and exact-head review are pending. No production activation is claimed.

## Gate status

| Gate | Required evidence | Status |
|---|---|---|
| Product scope | Owner-approved MEM-PKG-04 feature list and explicit exclusions | PASS — approved in conversation 2026-12-13 |
| Architecture | Modular-monolith boundaries, no duplicate domain services | PASS — design constraints recorded |
| Data model | Prisma models and SQL migration with FK/index/check/immutability constraints | IMPLEMENTED ON BRANCH — migration parity and disposable PostgreSQL CI pending |
| API contract | Four registry/version routes, OWNER-only permission, branch scope, DTOs and typed OpenAPI responses | IMPLEMENTED ON BRANCH — drift check pending |
| Security/privacy | OWNER-only registry access, branch checks, descriptive-only allow-listed JSON schema, immutable snapshots | IMPLEMENTED ON BRANCH — negative authorization tests pending; evaluation remains out of scope |
| Integration | Central AuditService reused; no subscription, entitlement, access, notification or finance integration in Slice 1 | IMPLEMENTED ON BRANCH — no operational side effects by design |
| Tests | Definition validation unit tests; PostgreSQL E2E for OWNER-only access, branch drafts, stale versions, immutable snapshots and audit | AUTHORED — CI pending |
| OpenAPI | Four controller operations and typed request/response schemas | IMPLEMENTED ON BRANCH — drift check pending |
| Independent review | Exact-head review by a reviewer other than the driver | PENDING |
| CI | Run ID, exact head SHA, conclusion and workflow-step evidence | NOT RUN |
| Production readiness | Backup/restore rehearsal, production approval, migration and deployment gates | NOT AUTHORIZED |

## First implementation slice — authored on the feature branch

The first code slice is a safe, owner-controlled policy registry and version foundation. It does not change subscription sale, entitlement, check-in or access outcomes. Policy records remain inert; no optional business capability is enabled by this slice.

Implemented scope:
- Policy identity, typed kind, organization/branch scope and explicit lifecycle enum (only DRAFT creation/versioning is currently exposed).
- Immutable version records and compare-and-swap draft revision.
- New `membership.policy.manage` permission granted only to OWNER through the existing fixed RBAC map.
- Central AuditService events in the same transaction as policy and version creation.
- Branch-scope validation and branch FK constraints.
- Allow-listed descriptive JSON schema v1; no executable expressions.
- Database trigger preventing update/delete of policy version snapshots.
- No policy evaluation, approval workflow, activation, UI, subscription/entitlement/check-in integration or financial side effects.

## Verification plan

The implementation branch has authored the checks below; report them as verified only after the CI run for the exact branch head completes.

When code is authorized and present:
1. Validate Prisma schema and apply migrations to a clean disposable PostgreSQL database.
2. Verify schema/migration parity.
3. Run backend lint, typecheck and build.
4. Run unit tests for lifecycle transitions, policy definition validation and configuration invariants.
5. Run PostgreSQL integration tests for uniqueness, version immutability, transaction rollback and concurrent updates.
6. Run E2E tests for OWNER authorization, non-OWNER denial, branch isolation, idempotent requests and disabled-by-default behavior.
7. Verify OpenAPI route/auth/permission/response parity.
8. Review the exact PR head independently.
9. Report exact CI run ID, head SHA, conclusion and step counts. Do not infer success from a commit or a started run.

## Remaining decisions before Slice 2

- Set the default for separation-of-duties and decide whether sequential/parallel quorum configuration is part of the first approval-workflow release. These were not specified by the approved recommendation and must not be inferred.
- Define the typed rule payloads and exact evaluation semantics for each policy kind before any evaluator or operational integration is built.

All other eight recommendation areas are approved as recorded in spec §8. Slice 1 remains limited to the policy registry/version foundation and must not implement policy evaluation, approvals, activation, entitlement, check-in, subscription-sale or financial side effects.

## Non-goals for this slice

No UI placeholders, no fake dashboard metrics, no generic feature-flag platform, no autonomous AI actions, no duplicate audit/notification/backup/monitoring services, no LedgerService changes and no production activation.
