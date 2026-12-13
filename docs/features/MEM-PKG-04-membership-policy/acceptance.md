# MEM-PKG-04 — Acceptance and Verification

**Feature:** Membership Policy  
**Baseline:** `main @ 97ba122133febdca19592998ee1c40845be97ee8`  
**Current disposition:** Slice 1 registry/version foundation implemented on the feature branch; CI passed on the latest documented head; exact-head review is pending. No production activation is claimed.

## Gate status

| Gate | Required evidence | Status |
|---|---|---|
| Product scope | Owner-approved MEM-PKG-04 feature list and explicit exclusions | PASS — approved in conversation 2026-12-13 |
| Architecture | Modular-monolith boundaries, no duplicate domain services | PASS — design constraints recorded |
| Data model | Prisma models and SQL migration with FK/index/check/immutability constraints | PASS — Prisma validation, PostgreSQL 18 migration deploy and schema/migration parity passed in CI run 49108233639 |
| API contract | Five registry/version routes, OWNER-only permission, branch scope, DTOs and typed OpenAPI responses | PASS — route/auth/permission/DTO/OpenAPI drift check passed in CI run 49110057511 |
| Security/privacy | OWNER-only registry access, branch checks, descriptive-only allow-listed JSON schema, immutable snapshots | PASS for Slice 1 — OWNER-only denial, allow-list validation, version-history scope and DB immutability tests passed in CI run 49110057511; policy evaluation remains out of scope |
| Integration | Central AuditService reused; no subscription, entitlement, access, notification or finance integration in Slice 1 | PASS for Slice 1 — central audit transaction tests passed; no operational side effects by design |
| Tests | Definition validation unit tests; PostgreSQL E2E for OWNER-only access, branch drafts, stale versions, immutable snapshots, version history and audit; React workspace history/comparison tests | PASS — frontend tests, backend unit/integration, E2E and dashboard browser tests passed in CI run 49109767034 |
| OpenAPI | Five controller operations and typed request/response schemas | PASS — OpenAPI drift and typed response checks passed in CI run 49110057511 |
| Independent review | Exact-head review by a reviewer other than the driver | PENDING |
| UI | OWNER-only React workspace for policy list, draft creation, current-version view, immutable history, field-level comparison and next-version creation | PASS — permission-filtered route, history/comparison rendering and component tests passed in CI run 49110057511 |
| CI | Run ID, exact head SHA, conclusion and workflow-step evidence | PASS — run 49110057511, head `cddcb25a319c77f7ef585de8abb632304ec85821`, 28/28 steps successful, 0 failed, 0 skipped |
| Production readiness | Backup/restore rehearsal, production approval, migration and deployment gates | NOT AUTHORIZED |

## First implementation slice — implemented and CI-verified on the feature branch

The first code slice is a safe, owner-controlled policy registry and version foundation. It does not change subscription sale, entitlement, check-in or access outcomes. Policy records remain inert; no optional business capability is enabled by this slice.

Implemented scope:
- Policy identity, typed kind, organization/branch scope and explicit lifecycle enum (only DRAFT creation/versioning is currently exposed).
- Immutable version records and compare-and-swap draft revision.
- New `membership.policy.manage` permission granted only to OWNER through the existing fixed RBAC map.
- Central AuditService events in the same transaction as policy and version creation.
- Branch-scope validation and branch FK constraints.
- Allow-listed descriptive JSON schema v1; no executable expressions.
- Database trigger preventing update/delete of policy version snapshots.
- OWNER-only React workspace integrated into the existing grouped System & Governance navigation; it lists/filters policies, creates organization/branch drafts, displays current version and complete immutable history, compares a prior version field-by-field against the current one, and creates a new immutable draft version.
- No policy evaluation, approval workflow, activation, subscription/entitlement/check-in integration or financial side effects.

## Verification evidence

- Backend registry implementation CI: [49108233639](https://github.com/amer7422-code/arimasgym/actions/runs/49108233639), exact head `384f4b35c1ea20a41aec6ae31527392fc7e4db66`, success (28/28 steps).
- Current Slice 1 UI + version-history + comparison CI: [49109767034](https://github.com/amer7422-code/arimasgym/actions/runs/49109767034), exact code head `35dff28f4369ed878e3bf2ccd390b9194e2f3114`, success (28/28 steps; 0 failed, 0 skipped).
- Latest documented head CI: [49110057511](https://github.com/amer7422-code/arimasgym/actions/runs/49110057511), exact head `cddcb25a319c77f7ef585de8abb632304ec85821`, success (28/28 steps; 0 failed, 0 skipped).
- Coverage includes Prisma validation, PostgreSQL 18 migration deployment, schema/migration parity, no-tenant guard, frontend/backend lint and typecheck, OpenAPI drift, builds, frontend tests, backend unit/integration tests, E2E and dashboard browser tests.
- These runs verify their exact SHAs. Any subsequent implementation or documentation commit receives its own CI run.

## Verification plan

Repeat the following checks for any subsequent implementation head:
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
