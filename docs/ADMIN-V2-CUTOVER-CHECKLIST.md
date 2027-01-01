# React Admin Cutover

**Date:** 2026-12-08  
**Decision:** The owner confirmed there are no active gym operations and authorized retirement of the legacy console.  
**Status (`2026-12-30`):** Code cutover is **complete on `main`** (`src/app.setup.ts` serves `admin-v2/` at `/admin/` and redirects `/admin-v2/` with `301`; legacy `admin/` directory is removed). Release-gate checkboxes below remain unchecked because they require exact-head CI and live production verification evidence.  
**Canonical staff UI:** `/admin/`  
**Implementation:** React + Vite from `frontend/`, production bundle in generated `admin-v2/`.

## Scope

- Serve the React dashboard at the canonical `/admin/` path.
- Change Vite's asset base to `/admin/` while keeping its generated output isolated in `admin-v2/`.
- Remove the legacy plain-JavaScript UI files under `admin/`.
- Remove the legacy-only Playwright suite and run the React suite at `/admin/`.
- Keep `/admin-v2/` as a temporary compatibility redirect to `/admin/`.
- Preserve NestJS API routes, authentication, session handling, permissions, branch scope, database schema and business services.

## Release gates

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
