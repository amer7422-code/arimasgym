# ARIMAS GYM — Staff Console (`frontend/`)

This independent React package powers the **canonical staff console** for ARIMAS GYM.

- **Source:** `frontend/`
- **Production output:** repository-root `admin-v2/` (gitignored, built automatically by root `npm run build`)
- **Canonical URL:** `/admin/` (served by NestJS in [`src/app.setup.ts`](../src/app.setup.ts); `/admin-v2/` returns a `301` redirect to `/admin/`)
- **Legacy console:** retired and removed from the repository (cutover checklist: [`docs/ADMIN-V2-CUTOVER-CHECKLIST.md`](../docs/ADMIN-V2-CUTOVER-CHECKLIST.md))
- **Feature modules:** **27** directories under `frontend/src/features/` (114 unit tests)

## Commands

Install dependencies with `npm ci` (or `npm ci --prefix frontend` from the repo root), then run from `frontend/`:

- `npm run dev` — Vite development server on port `5173` (or configured port)
- `npm run typecheck` — strict TypeScript check
- `npm run build` — typecheck and build into `../admin-v2/`
- `npm run test` — Vitest unit tests (including design rules checks such as `appleScreens.test.ts`)

> Per [`AGENTS.md`](../AGENTS.md) §7, agents must ask the owner before running tests, typecheck, or builds.

## Design and security rules

- **Apple design system (mandatory for new/updated screens):** read [`docs/features/APPLE-DESIGN-FOR-NEW-SCREENS.md`](../docs/features/APPLE-DESIGN-FOR-NEW-SCREENS.md) before modifying screens (`AGENTS.md` §12). `frontend/src/shared/ui/appleScreens.test.ts` enforces this rule.
- **Icon system:** follow [`docs/UI-ICONS-02-icon-rules.md`](../docs/UI-ICONS-02-icon-rules.md) and [`docs/UI-ICONS-03-icon-system.md`](../docs/UI-ICONS-03-icon-system.md).
- **Strict CSP:** the production build uses same-origin external JavaScript and CSS assets. Do not add inline scripts, inline style attributes, runtime style injection, or CSP exceptions. Do not place secrets in Vite environment variables.
- **Authorization:** UI visibility is never authorization; NestJS enforces permissions and branch scope on every API call.
- **OpenAPI alignment:** request/response types follow [`docs/openapi.json`](../docs/openapi.json).