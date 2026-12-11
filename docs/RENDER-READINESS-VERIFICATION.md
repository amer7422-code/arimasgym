# Database and Render Readiness Verification

> **Evidence age:** The live endpoint probe below was completed on 2026-12-07. It is a historical successful probe, not a fresh 2026-12-11 production verification. Do not infer current service health, current Render dashboard settings, or migration compatibility from it. The Render service was originally created in the dashboard; `render.yaml` mirrors the configuration and does not by itself prove or mutate live service settings. `start:prod` applies pending Prisma migrations before starting the server, so production deployment remains a separately approved, migration-reviewed action.

## Production endpoints (verified 2026-12-07)

| Item | Value |
|---|---|
| Public domain | `https://www.arimasgym.com` (CNAME to the Render service). `https://arimasgym.com` answers 301 to `https://www.arimasgym.com`. |
| Render service | `srv-dcan75e8bjmc73anv25g` "arimasgym", Frankfurt, branch `main`, auto-deploy on every commit |
| Render hostname | `https://arimasgym-b1uk.onrender.com` |
| Database | Neon PostgreSQL, eu-central-1, reached through the Neon pooler host (from the Render deploy log line `Datasource "db"`) |
| Probe | `GET https://www.arimasgym.com/health/live` → 200; `GET /health/ready` → 200 `{"status":"ok","database":"up"}` |

`api.arimasgym.com` is not used and has no DNS record. The API and the staff console are served from the same origin (`/admin/`).

## Why this check exists

The normal CI workflow in `.github/workflows/ci.yml` provisions a disposable PostgreSQL 18 service (same major version as production on Neon) and sets a test-only `DATABASE_URL`. It deliberately does not read the repository-level `DATABASE_URL` secret and does not connect to development or production databases.

Render receives its own `DATABASE_URL` through the service environment. The service's `/health/ready` endpoint performs a database readiness check. A configured variable alone does not prove that the deployed service can connect.

## Safe verification workflow

`.github/workflows/render-readiness-smoke.yml` is a read-only smoke check (default URL `https://www.arimasgym.com`):
1. Calls `/health/live`.
2. Calls `/health/ready`; HTTP 200 proves the deployed Render service can reach the database configured in its own environment.

It does not run migrations, issue SQL from GitHub Actions, read or print secrets, modify database rows, or deploy the application.

## Run it

- Open GitHub → Actions → `render-readiness-smoke` → **Run workflow** (keep the default URL, or use the onrender.com hostname above).
- A failed readiness check should be investigated in Render logs and the service environment; do not paste the database URL or password into a ticket or chat.

## Deploy behaviour to keep in mind

- Every merge to `main` deploys, and `npm run start:prod` runs `prisma migrate deploy` first: **merging a migration applies it to the production database.** Such merges need the owner's explicit approval.
- Recommended dashboard setting: Health Check Path `/health/ready`, so a deploy that cannot reach the database is not promoted (`render.yaml` records this; the live service was created in the dashboard and does not read `render.yaml`).
- Migrations run over a direct (non-pooled) connection: `npm run start:prod` calls `scripts/migrate-deploy.cjs`, which uses `DIRECT_URL` when set, otherwise turns the Neon pooler host in `DATABASE_URL` (`<endpoint>-pooler.<region>…neon.tech`) into Neon's direct host, otherwise uses `DATABASE_URL` unchanged. The app itself keeps the pooled `DATABASE_URL`. The script logs only the host it used. Reason: Prisma migrations need a stable session; through a transaction-mode pooler they can fail with lock or prepared-statement errors.

## Network and environment cautions

- No CI workflow consumes the repository-level `DATABASE_URL` secret. This smoke test does not read it or connect to the database from GitHub-hosted runners.
- `/health/ready` checks the database from the Render service's own network and environment.
- Development and production must use distinct databases and separate credentials.
- This check is read-only and is not a backup, migration, restore, or full production acceptance test.

Official references:
- [Render Web Services](https://render.com/docs/web-services)
- [Render Custom Domains](https://render.com/docs/custom-domains)


**Workflow caveat (2026-12-11):** The presence of `.github/workflows/render-readiness-smoke.yml` is not evidence that GitHub Actions is currently enabled or that the workflow has run. Verify account/workflow availability before relying on it. No fresh production smoke check was run as part of this documentation/build-readiness work.
