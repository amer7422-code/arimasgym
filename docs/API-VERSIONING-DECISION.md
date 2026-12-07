# API Versioning and Compatibility Decision

**Decision ID:** API-003  
**Status:** Accepted for the current single-organization operational API  
**Decision date:** 2026-12-07  
**Baseline:** main @ 1835a0f9b03a758e8953718d4ab0a06d79ca8fc8

## Context

The current NestJS API is consumed by the same-origin Admin console. The future Flutter Member and Staff applications are not yet implemented. The current route inventory is unprefixed (for example, /members, /payments, and /reports/summary) and is verified against docs/openapi.json in CI. Introducing a prefix now would create routing churn without an active independently released client that needs parallel major versions.

## Decision

1. **Do not introduce a version prefix yet.** Preserve existing unprefixed routes as the current compatibility baseline. Do not rename routes or add duplicate aliases merely to make them look versioned.
2. **The OpenAPI info.version is the contract release identifier**, not a promise that every route has a dedicated DTO. Increment it when the published contract changes; keep it aligned with the release notes.
3. **Backward-compatible changes are additive:** optional request fields, new response fields, new endpoints, and new enum values only when clients are specified to tolerate unknown values. Existing field meanings, authorization, branch scope, monetary currency semantics, status codes, and idempotency behavior must not silently change.
4. **Breaking changes require a new major route namespace** (for example, /api/v2) only when at least one independently deployed client cannot be migrated atomically. The existing routes remain the previous major during a defined migration window; no implicit rewrite or redirect for authenticated mutations.
5. **Deprecation is explicit:** document the affected operation, replacement, removal date and client owner; emit Deprecation and Sunset response headers when the old operation is formally deprecated; publish a migration note. Do not remove the old contract before the announced sunset and adoption checks pass.
6. **Client compatibility is tested from OpenAPI:** each independently released client pins a contract version and has contract tests for auth audience, permission errors, pagination, idempotency, decimal-string money, currency labels and branch-scoped behavior.
7. **Security and finance invariants are never version-negotiated away:** a new API major must preserve backend authorization, branch isolation, immutable ledger rules, transaction currency grouping and replay protection.

## Version introduction gate

A path prefix may be introduced only after all of the following are true:

- A separately deployed Member or Staff client exists and its release cadence can differ from the API.
- A concrete incompatible change cannot be handled through additive evolution or coordinated client rollout.
- A migration ADR lists affected routes, request/response schemas, permissions, branch scope, error semantics and idempotency behavior.
- Both versions have CI contract tests and an explicit support/sunset window.
- Observability can identify client version usage without logging credentials or sensitive personal data.

## Current implementation mapping

| Concern | Current behavior | Required guard |
|---|---|---|
| Route namespace | Unprefixed NestJS controller routes | Keep stable until version-introduction gate passes |
| Contract document | OpenAPI 3.1, info.version = 1.2.1 | Update with every released contract change |
| Drift detection | npm run api:verify in CI | New routes and auth/permission metadata must be documented |
| Request validation | Global whitelist + reject unknown fields | Additive fields require explicit DTO and OpenAPI updates |
| Response schemas | Typed report-summary response; other success schemas remain broad | Migrate endpoint-by-endpoint; do not tighten global schema by assumption |
| Monetary values | Decimal strings with explicit currency dimensions | Never change amount meaning or combine unlike currencies |
| Pagination | page/pageSize/total/items on high-volume lists | Preserve bounds and stable sorting semantics |
| Authentication | Separate STAFF and MEMBER audiences | Never accept one audience on the other's endpoints |

## Consequences

- No runtime routing change is required for API-003.
- Existing Admin clients continue using their current routes.
- Future mobile clients can begin against the published contract without requiring a premature /v1 namespace.
- A future breaking release requires a separate reviewed implementation task, not an undocumented route rewrite.

## Verification

- docs/openapi.json is the current route/auth/permission contract.
- scripts/verify-openapi-routes.cjs and npm run api:verify enforce route and authorization parity.
- CI runs OpenAPI verification with build and E2E checks.
