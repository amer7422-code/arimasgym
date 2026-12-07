# Database and Render Readiness Verification

## Why this check exists

The normal CI workflow in `.github/workflows/ci.yml` provisions a disposable PostgreSQL 16 service and sets a test-only `DATABASE_URL`. It deliberately does not read the repository-level `DATABASE_URL` secret and does not connect to development or production databases.

Render receives its own `DATABASE_URL` through the service environment. The service's `/health/ready` endpoint performs a database readiness check. A configured variable alone does not prove that the deployed service can connect.

## Safe verification workflow

`.github/workflows/render-readiness-smoke.yml` is a read-only smoke check:
1. Confirms the GitHub Actions secret `DATABASE_URL` is injected, without printing or using its value.
2. Calls `https://api.arimasgym.com/health/live`.
3. Calls `https://api.arimasgym.com/health/ready`; HTTP 200 proves the deployed Render service can reach the database configured in its own environment.

It does not run migrations, issue SQL from GitHub Actions, read or print secrets, modify database rows, or deploy the application.

## Run it

After the workflow is merged to `main`:
- Open GitHub → Actions → `render-readiness-smoke`.
- Choose **Run workflow**.
- Review the three step results. A failed readiness check should be investigated in Render logs and service environment; do not paste the URL or password into a ticket/chat.

The initial PR branch push also triggers this check so the current secret and public Render health can be verified without merging a runtime change.

## Network and environment cautions

- The GitHub secret is only checked for presence; this workflow does not attempt a direct database connection from GitHub-hosted runners. This avoids requiring the database to be publicly reachable.
- `/health/ready` checks the database from the Render service's own network and environment.
- A GitHub Actions secret and Render environment variable are separate settings. Confirm both were added to the intended repository/service/environment.
- Development and production must use distinct databases and separate environment-specific credentials. Do not use one URL for both environments.
- This check is read-only and is not a backup, migration, restore, or full production acceptance test.
