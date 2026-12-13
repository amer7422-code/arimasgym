# MEM-PKG-04 — Acceptance and Verification

**Feature:** Membership Policy  
**Baseline:** `main @ 97ba122133febdca19592998ee1c40845be97ee8`  
**Current disposition:** Specification / contract preparation. No runtime implementation is claimed.

## Gate status

| Gate | Required evidence | Status |
|---|---|---|
| Product scope | Owner-approved MEM-PKG-04 feature list and explicit exclusions | PASS — approved in conversation 2026-12-13 |
| Architecture | Modular-monolith boundaries, no duplicate domain services | PASS — design constraints recorded |
| Data model | Schema, migration, FK/index/constraint review, rollback/recovery | PENDING — no schema change |
| API contract | Routes, auth, permissions, branch scope, DTOs, responses, errors, idempotency | PENDING — implementation contract required |
| Security/privacy | Owner-approved authorization, separation-of-duties, evaluation failure and retention decisions | PENDING — see spec §8 |
| Integration | Members, Subscriptions, Entitlements, Access & Attendance, Audit, Notifications, Finance | PENDING — contracts not implemented |
| Tests | Unit, PostgreSQL integration, E2E, branch isolation, negative authorization, concurrency, idempotency | NOT RUN |
| OpenAPI | Actual controller/API parity and endpoint response schemas | PENDING |
| Independent review | Exact-head review by a reviewer other than the driver | PENDING |
| CI | Run ID, exact head SHA, conclusion and workflow-step evidence | NOT RUN |
| Production readiness | Backup/restore rehearsal, production approval, migration and deployment gates | NOT AUTHORIZED |

## First implementation slice proposed

The first code slice should be a safe, owner-controlled policy registry and version foundation. It must not change subscription sale, entitlement, check-in or access outcomes. It must remain disabled/inert until the related capabilities are implemented, configured and accepted.

Candidate scope:
- Policy identity, type, scope and immutable version records.
- Draft creation and revision.
- Explicit lifecycle state model.
- OWNER-only initial API guard, unless the owner approves a different initial role matrix.
- Append-only audit through central AuditService.
- Branch scope checks for branch-specific records.
- No policy evaluation, no automatic enforcement, no access or financial side effects.

## Verification plan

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

## Known blockers / owner confirmations

- Confirm first-release role matrix for policy create/review/approve/configure.
- Confirm branch-manager draft and review scope.
- Confirm versioned JSON schema vs fully relational typed rules.
- Confirm default separation-of-duties and approval quorum semantics.
- Confirm fail-safe behavior separately for check-in and subscription sale.
- Confirm new-subscription-only default and explicit approval for existing subscriptions.
- Confirm per-capability disabled-by-default feature activation.
- Confirm retention/privacy alignment with central policy.

## Non-goals for this slice

No UI placeholders, no fake dashboard metrics, no generic feature-flag platform, no autonomous AI actions, no duplicate audit/notification/backup/monitoring services, no LedgerService changes and no production activation.
