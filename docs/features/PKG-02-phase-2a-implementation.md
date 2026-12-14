# PKG-02 Phase 2a — Implementation record

**Status:** implementation in PR #188; not merged or applied to production.
**Scope:** package types, reversible archive, member-app display metadata, package statistics, and the additive 2a database foundation.

## Migration

- Directory: `prisma/migrations/20261214220000_pkg_02_phase_2a`
- Creates organization-wide `plan_types` with case-insensitive name uniqueness, active state and sort order.
- Adds `plans.type_id`, archive metadata, `show_in_app`, sale eligibility metadata, access-window and freeze metadata, guest-pass count, and display highlights.
- Adds subscription snapshot columns for access windows, freeze minimum policy and included guest passes.
- Adds `FreezeMinimumExtension` and `AccessReason.OUTSIDE_ALLOWED_TIME`.
- Adds the required CHECK constraints and indexes.
- No backfill or data rewrite; existing subscriptions receive null/neutral defaults and retain current behavior.

## Delivered application surface

- Owner-only package type list/create/update/deactivate endpoints; no hard delete.
- Owner-only archive/restore endpoints. Archive sets inactive and records actor/time; restore is audited and reactivates the package.
- Package create/update accepts package type and member-app visibility. The `highlights` column is present in the additive schema but intentionally not exposed until phase 2d.
- Member catalogue endpoint returns only active, unarchived, published packages for the member's home branch, within the configured display sale window, with remaining global sales capacity, and consistent with branch access scope. It is display-only; it does not create sales.
- Owner-only per-branch statistics include sales, active subscriptions, distinct active members, remaining sessions and remaining global seats.
- Package type changes are audited with the owner identity; archive/restore are audited and publish outbox events.
- The API contract catalogue and OpenAPI schemas/routes are updated.

## Explicitly deferred

- 2b: enforcing sale windows, seat limits, gender/age and first-subscription rules during sale.
- 2c: enforcing access windows and minimum freeze rules.
- 2d: highlights, services and package inclusions.
- PKG-03: upgrade flows.

The schema fields required by 2b/2c are present as neutral snapshots/metadata only; this PR does not claim those rules are enforced.

## Verification and production safety

- CI must pass on the exact PR head, including Prisma schema/migration drift, PostgreSQL 18 migration deployment, backend/frontend type checks, lint, API inventory, tests and builds.
- Migration rehearsal was run on a Neon branch copied from production. SQL execution, required columns, enums, constraints, indexes and case-insensitive uniqueness were checked.
- Production has not been changed. Before production migration, create a fresh manual snapshot of the production branch and record its ID here.
- The approved production sequence is: merge the reviewed PR, confirm main CI, snapshot production, run `prisma migrate deploy` against production, then verify `_prisma_migrations`, schema objects and application health.

## Rollback

The preferred recovery is restoring the fresh production snapshot. If a controlled schema rollback is required, first verify no code/data uses the new fields or enum value; drop the new CHECK constraints, indexes, FK, added columns, `FreezeMinimumExtension`, and `plan_types`. PostgreSQL cannot conveniently remove one `AccessReason` enum value; `OUTSIDE_ALLOWED_TIME` remains unused, as specified by the design. Do not run a destructive rollback without an explicit owner decision and a verified recovery point.
