# ARIMAS GYM — React admin-v2

This package is intentionally independent from the NestJS root package.

- Source: `frontend/`
- Production output: repository-root `admin-v2/`
- Preview URL: `/admin-v2/`
- Existing console: `/admin/` (unchanged and retained)

## Commands

Install the committed, reproducible dependency graph with `npm ci` before running the commands below.

Run from this directory:

- `npm run dev` — Vite development server on port 5174
- `npm run typecheck` — strict TypeScript check
- `npm run build` — typecheck and build into the isolated `admin-v2/` directory
- `npm run test` — frontend unit tests

The production build uses same-origin external JavaScript and CSS assets. Do not add inline scripts, inline style attributes, runtime style injection, or CSP exceptions. Do not place secrets in Vite environment variables.

The initial shell authenticates against the existing API. It does not create business data or claim that operational workflows have been migrated. Until each workflow passes its migration acceptance gate, use `/admin/` for operations.