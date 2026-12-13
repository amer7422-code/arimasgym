# MEM-PKG-04 — Acceptance and Verification

**Feature:** Membership Policy  
**Baseline:** `main @ 97ba122133febdca19592998ee1c40845be97ee8`  
**Current disposition:** Slice 1 registry/version foundation and the structured Terms & Conditions draft editor are implemented on the feature branch. The owner has directed that every unresolved product decision remain optional/configurable; the controlling rule is recorded in spec §8.4. The latest exact code head passed CI run 49112827570. No production activation is claimed.

## Configuration contract status

- **PASS — product contract approved:** §7 of the canonical feature spec now defines independent capability keys, OWNER-only configuration, typed/versioned validation, configured versus effective state, dependency blocking, scope rules, audit atomicity, safe failure and the technical approval boundary.
- **IMPLEMENTED ON FEATURE BRANCH:** Membership Policy-specific settings models, typed allow-listed catalog, OWNER-only API, explicit organization/branch scopes, immutable setting versions, compare-and-swap updates and atomic AuditService records.
- **NOT IMPLEMENTED:** no settings UI, generic feature-flag service, approval/scheduling workflow, or runtime activation of the eight catalogued capabilities. Their effective state remains NOT_IMPLEMENTED when enabled.

## Gate status

| Gate | Required evidence | Status |
|---|---|---|
| Product scope | Owner-approved MEM-PKG-04 feature list and explicit exclusions | PASS — approved in conversation 2026-12-13 |
| Architecture | Modular-monolith boundaries, no duplicate domain services | PASS — design constraints recorded |
| Data model | Policy registry and capability setting/version Prisma models, additive SQL migrations, FK/index/check/scope constraints and immutable version triggers | PASS — exact head `28bd1bcb7bf762d4f94c1b47c596b80fb226dbcd`, CI run 49119945152; Prisma validation, PostgreSQL 18 migration apply and schema/migration parity passed |
| API contract | Registry/version routes plus capability catalog/read/update/history routes, OWNER-only permission, branch scope, DTOs and typed OpenAPI responses | PASS — exact head `28bd1bcb7bf762d4f94c1b47c596b80fb226dbcd`, CI run 49119945152 |
| Security/privacy | OWNER-only registry access, branch checks, descriptive-only allow-listed JSON schema, immutable snapshots | PASS for Slice 1 — OWNER-only denial, allow-list validation, version-history scope and DB immutability tests passed in CI run 49110469081; policy evaluation remains out of scope |
| Integration | Central AuditService reused; no subscription, entitlement, access, notification or finance integration in Slice 1 | PASS for Slice 1 — central audit transaction tests passed; no operational side effects by design |
| Tests | Definition validation unit tests; PostgreSQL E2E for OWNER-only access, branch drafts, stale versions, immutable snapshots, version history, audit and structured terms clause snapshot/acknowledgement semantics; React workspace history/comparison and structured clause editor tests | PASS — all frontend/backend, unit/integration, PostgreSQL E2E and dashboard browser tests passed in CI run 49113940473 on exact head `02bc263d95daf632e8b241b953450f1eea03bafe` |
| OpenAPI | Five controller operations and typed request/response schemas | PASS — OpenAPI drift and typed response checks passed in CI run 49110469081 |
| Exact-head review | Review of exact current PR head under AGENTS.md; no author self-approval | PENDING |
| UI | OWNER-only React workspace for policy list, draft creation, current-version view, immutable history, field-level comparison, next-version editing and structured terms clauses | PASS — permission-filtered route, history/comparison, clause rendering and acknowledgement-setting preservation passed in CI run 49112827570 on exact head `9ae72487b874c93ed211adcf9c029eeffdb1a715` |
| CI | Run ID, exact head SHA, conclusion and workflow-step evidence | PASS — exact capability-settings head `28bd1bcb7bf762d4f94c1b47c596b80fb226dbcd`, run 49119945152, 28/28 steps successful, 0 failed, 0 skipped. |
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

## Owner direction — unresolved decisions remain optional/configurable

The owner's instruction on 2026-12-13 is controlling: any product decision not yet resolved must be modeled as an optional, OWNER-configurable setting rather than inferred or hard-coded. This applies to SoD, approval routing and quorum, delegation, escalation, scheduling timezone, pause/resume, schedule overlap and any other unresolved option.

- An optional capability stays disabled when its required configuration is unset.
- No default value, route, quorum, timezone, overlap winner, timer or delegate is inferred.
- A configured option must be validated, versioned where it changes policy behavior, audited and enforced server-side.
- The owner may leave an optional capability disabled.
- Mandatory authentication, authorization, branch isolation, audit, privacy, data integrity and safe-failure controls are never optional.

See canonical spec §8.4 for the full option-by-option behavior.

## Structured Terms & Conditions draft editor — implemented on the feature branch

The OWNER workspace now exposes structured clause editing for `TERMS_AND_CONDITIONS` drafts and their next immutable draft versions:

- Add and remove clauses; each clause has a stable unique key, title and body.
- Clause acknowledgement is a three-state owner-authored value: unset, required, or not required. Unset remains unset; no acknowledgement behavior is inferred.
- New-version editing starts from a copy of the current version's content and clauses, so an owner can make a focused revision without silently dropping prior clauses. Saving still creates a new immutable version.
- Clause editing is hidden for policy kinds other than `TERMS_AND_CONDITIONS`.
- Existing server-side allow-list validation remains authoritative for field lengths, key format/uniqueness, clause count and policy kind. The UI is not an authorization boundary.
- This is draft content management only. It does not collect member consent, require an acknowledgement during sale/check-in, issue legal advice, publish terms, or change any existing/new subscription.
- Frontend component coverage verifies clause rendering and preservation of acknowledgement configuration in the next-version editor. Exact-head CI is required before claiming verification.

## Verification evidence

- Backend registry implementation CI: [49108233639](https://github.com/amer7422-code/arimasgym/actions/runs/49108233639), exact head `384f4b35c1ea20a41aec6ae31527392fc7e4db66`, success (28/28 steps).
- Current Slice 1 UI + version-history + comparison CI: [49109767034](https://github.com/amer7422-code/arimasgym/actions/runs/49109767034), exact code head `35dff28f4369ed878e3bf2ccd390b9194e2f3114`, success (28/28 steps; 0 failed, 0 skipped).
- Latest registry + refresh + structured Terms & Conditions editor + PostgreSQL clause-version E2E CI: [49113940473](https://github.com/amer7422-code/arimasgym/actions/runs/49113940473), exact code/test head `02bc263d95daf632e8b241b953450f1eea03bafe`, success (28/28 steps; 0 failed, 0 skipped).
- Coverage includes Prisma validation, PostgreSQL 18 migration deployment, schema/migration parity, no-tenant guard, frontend/backend lint and typecheck, OpenAPI drift, builds, frontend tests, backend unit/integration tests, E2E and dashboard browser tests.
- Each CI run verifies only its exact SHA. Any subsequent implementation or documentation commit requires its own CI evidence.

## Structured terms API verification

PostgreSQL E2E coverage verifies that:
- structured clauses survive the create and next-version API paths;
- an explicit acknowledgement setting is preserved per immutable version;
- an unset acknowledgement remains absent rather than being coerced to true or false;
- prior clause snapshots remain unchanged after a new version is created; and
- audit events retain policy/version metadata without copying clause text.

## Verification plan

Repeat the following checks for any subsequent implementation head:
1. Validate Prisma schema and apply migrations to a clean disposable PostgreSQL database.
2. Verify schema/migration parity.
3. Run backend lint, typecheck and build.
4. Run unit tests for lifecycle transitions, policy definition validation and configuration invariants.
5. Run PostgreSQL integration tests for uniqueness, version immutability, transaction rollback and concurrent updates.
6. Run E2E tests for OWNER authorization, non-OWNER denial, branch isolation, idempotent requests and disabled-by-default behavior.
7. Verify OpenAPI route/auth/permission/response parity.
8. Review the exact PR head under AGENTS.md.
9. Report exact CI run ID, head SHA, conclusion and step counts. Do not infer success from a commit or a started run.

## Remaining decisions before dependent implementation

No unresolved product choice is to be converted into a mandatory default. Instead, each is an optional OWNER setting as documented in spec §8.4. The typed rule payloads and exact evaluation semantics for each policy kind still require a reviewed contract before an evaluator or operational integration is built. Any required but unset choice keeps its dependent capability disabled.

All other eight recommendation areas are approved as recorded in spec §8. Slice 1 remains limited to the policy registry/version foundation and must not implement policy evaluation, approvals, activation, entitlement, check-in, subscription-sale or financial side effects.

## Non-goals for this slice

No UI placeholders, no fake dashboard metrics, no generic feature-flag platform, no autonomous AI actions, no duplicate audit/notification/backup/monitoring services, no LedgerService changes and no production activation.


## Capability settings implementation slice

Eight Membership Policy capability keys cover SoD, approval routing, quorum, delegation duration, escalation, scheduling timezone source, pause/resume and overlap strategy. Each has typed/versioned strict config validation and explicit organization or branch scope with no inheritance. OWNER-only GET catalog, GET one, PUT setting and GET immutable history endpoints use expectedVersion=0 for creation and compare-and-swap for updates. Settings, immutable version snapshots and central AuditService events are atomic; audit excludes config values. All eight capabilities remain not implemented, so enabled settings return NOT_IMPLEMENTED and cannot activate workflows. Tests cover OWNER denial, branch denial, invalid config, stale versions, scope separation, audit minimization and immutable history. No UI, production migration, merge or deployment is included.
