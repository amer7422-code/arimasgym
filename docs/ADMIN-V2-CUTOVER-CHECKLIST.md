# React Admin Cutover

**Date:** 2026-12-08  
**Decision:** The owner confirmed there are no active gym operations and authorized retirement of the legacy console.  
**Canonical staff UI:** `/admin/`  
**Implementation:** React + Vite from `frontend/`, production bundle in generated `admin-v2/`.

## Current release record — 2026-12-09

This checklist records the release gates used before the cutover; its unchecked boxes are historical checklist items, not a statement that the cutover is still pending. PR #119 subsequently merged the canonical route cutover. PR #141 later merged grouped/collapsible navigation. PR #143 merged shared UI primitives; PR #144 merged subscription-action recovery; PR #170 established the shared working agreement. PR #142 remains open. A separate production HTTP readiness/smoke probe is not confirmed by this record.

The generated bundle directory name remains an implementation detail: Vite serves the React application at `/admin/`, while `/admin-v2/` is a compatibility redirect. The legacy plain-JavaScript console source has been removed. This checklist is a completed historical release record, not an instruction to repeat the cutover.

## Scope

- Serve the React dashboard at the canonical `/admin/` path.
- Change Vite's asset base to `/admin/` while keeping its generated output isolated in `admin-v2/`.
- Remove the legacy plain-JavaScript UI files under `admin/`.
- Remove the legacy-only Playwright suite and run the React suite at `/admin/`.
- Keep `/admin-v2/` as a temporary compatibility redirect to `/admin/`.
- Preserve NestJS API routes, authentication, session handling, permissions, branch scope, database schema and business services.

## Release gates (historical checklist; results are recorded by the merged release)

- [ ] Frontend typecheck, unit tests and production build pass.
- [ ] Backend lint, typecheck, build and E2E pass.
- [ ] Playwright React dashboard suite passes against `/admin/`.
- [ ] Static JS/CSS assets load under `/admin/assets/` with the strict CSP.
- [ ] `/admin-v2/` redirects to `/admin/`; old legacy asset URLs are not served.
- [ ] CI passes on the PR before merge.
- [ ] Production deployment is verified after merge.

## Data and API safety

This cutover removes only the obsolete browser UI source and its UI-only tests. It does not delete backend endpoints, staff accounts, passwords, sessions, database records, Prisma models, audit history, financial records or integrations. Server-side authorization remains authoritative.

## Rollback

Revert the cutover commit to restore the legacy static mount and assets. No database migration is part of this UI cutover.


## Current follow-up

The canonical route cutover is complete. Do not create a second frontend service or restore the retired legacy console. Current work should focus on feature-level contracts, permissions, acceptance and operational verification, not repeating the route migration.
