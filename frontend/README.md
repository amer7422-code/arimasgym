# ARIMAS GYM — React staff dashboard

The React application in this directory is the canonical staff dashboard.

- Source: `frontend/`
- Vite base path: `/admin/`
- Production build output: repository-root `admin-v2/` (generated; do not edit or commit build output)
- Production route: `/admin/`, served by NestJS from the same origin
- Former `/admin-v2/` preview route: compatibility redirect to `/admin/`
- API: same-origin NestJS API; no separate frontend service or API host is required

## Install and run locally

From the repository root:

```bash
npm ci
npm ci --include=dev --prefix frontend
npm run dev --prefix frontend
```

The Vite development server listens on port 5174. Do not place production secrets in Vite environment variables.

## Build and quality commands

From the repository root:

| Command | Purpose |
|---|---|
| `npm run build:frontend` | Clean-install frontend dependencies, including build-time devDependencies, then create the production bundle |
| `npm run build` | Build React into `admin-v2/`, then compile NestJS into `dist/` |
| `npm run typecheck --prefix frontend` | Strict frontend TypeScript check |
| `npm run test --prefix frontend` | Frontend unit tests |
| `npm run build --prefix frontend` | Build only the frontend bundle |

The frontend build uses Vite with `base: '/admin/'`, emits a manifest, disables source maps and does not inline assets. NestJS serves the generated assets at `/admin/`.

## Production and deployment notes

Render builds the single web service from the repository root. Its build command runs `npm ci`, Prisma generation and the root build. The root build explicitly installs frontend devDependencies with `npm ci --include=dev --prefix frontend`; this is required because Render builds with `NODE_ENV=production`.

The service starts with `npm run start:prod`, which runs Prisma migrations before starting the API. A deploy can therefore change the production database. Do not merge or deploy schema/migration changes without separate production approval and migration-safety review.

The React dashboard does not imply that every planned business workflow has been migrated or implemented. Treat each screen/action as available only when its backend contract, permission checks and acceptance tests exist.
