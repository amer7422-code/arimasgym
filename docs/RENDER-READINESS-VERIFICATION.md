# Database and Render Readiness Verification

## Why this check exists

The normal CI workflow in `.github/workflows/ci.yml` provisions a disposable PostgreSQL 16 service and sets a test-only `DATABASE_URL`. It deliberately does not read the repository-level `DATABASE_URL` secret and does not connect to development or production databases.

Render receives its own `DATABASE_URL` through the service environment. The service's `/health/ready` endpoint performs a database readiness check. A configured variable alone does not prove that the deployed service can connect.

## Safe verification workflow

`.github/workflows/render-readiness-smoke.yml` is a read-only smoke check:
1. Calls `https://api.arimasgym.com/health/live`.
2. Calls `https://api.arimasgym.com/health/ready`; HTTP 200 proves the deployed Render service can reach the database configured in its own environment.

It does not run migrations, issue SQL from GitHub Actions, read or print secrets, modify database rows, or deploy the application.

## Run it

After the workflow is merged to `main`:
- Open GitHub → Actions → `render-readiness-smoke`.
- Choose **Run workflow**.
- Enter the exact public Render service URL from Render Dashboard (do not guess the `onrender.com` hostname).
- Review the three step results. A failed readiness check should be investigated in Render logs and service environment; do not paste the URL or password into a ticket/chat.

This workflow is manual so the operator can enter the exact public Render URL shown in the Render Dashboard. The current configured custom domain `api.arimasgym.com` did not resolve from the GitHub-hosted runner during the initial probe; do not assume the domain is ready until DNS is fixed or the exact `onrender.com` URL is used.

## Network and environment cautions

- The existing CI workflow uses its own disposable PostgreSQL database. No current workflow consumes the repository-level `DATABASE_URL` secret. This smoke test deliberately does not read it or attempt a direct database connection from GitHub-hosted runners, avoiding any need to make the database publicly reachable.
- `/health/ready` checks the database from the Render service's own network and environment.
- A GitHub Actions secret and Render environment variable are separate settings. A secret stored at GitHub Environment scope is only available to a job assigned to that environment. The current CI does not need a production database secret.
- Development and production must use distinct databases and separate environment-specific credentials. Do not use one URL for both environments.
- This check is read-only and is not a backup, migration, restore, or full production acceptance test.


## Custom-domain DNS finding

The initial public probe of `api.arimasgym.com` returned DNS resolution failure from a GitHub-hosted runner. This is a hostname/DNS problem at the public edge; it does not prove that the database URL is wrong.

For the `api` subdomain:
1. In Render Dashboard → the exact web service → Settings → Custom Domains, confirm `api.arimasgym.com` is added.
2. Copy the exact service `onrender.com` hostname shown by Render. Do not derive or guess it from the service name.
3. At the DNS provider, create a CNAME record with host/name `api` pointing to that exact Render hostname.
4. Remove conflicting DNS records for the same hostname, then use Render's Verify action and wait for DNS propagation/TLS provisioning.
5. Re-run this workflow with the exact public URL shown by Render.

Official references:
- [Render Web Services](https://render.com/docs/web-services)
- [Render Custom Domains](https://render.com/docs/custom-domains)
- [Render DNS configuration](https://render.com/docs/configure-other-dns)
