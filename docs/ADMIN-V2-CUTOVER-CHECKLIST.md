# React Admin Cutover

**Date:** 2026-12-08  
**Decision:** The owner confirmed there are no active gym operations and authorized retirement of the legacy console.  
**Canonical staff UI:** `/admin/`  
**Implementation:** React + Vite from `frontend/`, production bundle generated in `admin-v2/`.

## Delivered release

- PR [#119](https://github.com/amer7422-code/arimasgym/pull/119) merged on 2026-12-08.
- Cutover commit: `f69cbe4f807d8330eac5786e09fd5b2b74f774e6`.
- GitHub Actions CI run [48015935727](https://github.com/amer7422-code/arimasgym/actions/runs/48015935727) completed successfully. The job passed frontend typecheck/unit/build, Prisma validation, PostgreSQL migration/schema parity, lint, backend typecheck/build/unit/E2E, OpenAPI route/authorization verification, and dashboard browser tests.
- The latest production deployment is Render deploy `dep-dcc3pbou01pc73arpk30`, status `live`, running main commit `60cf74a084c05fb8c31c617d61c1a68b184a2819`. This commit is later than and includes the merged cutover commit in main's history.
- Render's configured readiness path is `/health/ready`; the latest deployment reached Render's `live` state.

## Scope delivered

- Serve the React dashboard at the canonical `/admin/` path.
- Change Vite's asset base to `/admin/` while keeping generated output isolated in `admin-v2/`.
- Remove the legacy plain-JavaScript UI source under `admin/`.
- Remove the legacy-only Playwright suite and run the React suite at `/admin/`.
- Keep `/admin-v2/` as a 301 compatibility redirect to `/admin/`.
- Preserve NestJS API routes, authentication, session handling, permissions, branch scope, database schema and business services.

## Release gates

- [x] Frontend typecheck, unit tests and production build pass in CI run 48015935727.
- [x] Backend lint, typecheck, build, unit and E2E tests pass in CI run 48015935727.
- [x] Dashboard browser suite passes in CI run 48015935727.
- [x] CI passes on the cutover commit before merge.
- [x] Production deployment containing the cutover commit is verified Live on Render.
- [ ] Direct production smoke test of `/admin/`, `/admin/assets/*`, `/admin-v2/` redirect and strict CSP headers is separately recorded. CI browser tests passed, but this checklist does not treat CI as a substitute for an independently recorded production HTTP/browser smoke test.
- [ ] Confirm legacy static asset URLs are not served in production as a separate post-deploy check.

## Data and API safety

The cutover removes only the obsolete browser UI source and its UI-only tests. It does not delete backend endpoints, staff accounts, passwords, sessions, database records, Prisma models, audit history, financial records or integrations. Server-side authorization remains authoritative.

## Rollback

Revert the cutover commit to restore the legacy static mount and assets. No database migration is part of this UI cutover.
