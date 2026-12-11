# ARIMAS GYM — Frontend Design System and React Migration

**Status:** approved design principles; the original migration plan below is historical and has been superseded by the React cutover.  
**Target repository:** `amer7422-code/arimasgym`  
**Historical design baseline:** `main @ 7ed843d9957d1002ac9af485b94188a5d65a9c73`  
**Runtime reference:** `frontend/README.md`, `docs/UI-03-REACT-FOUNDATION.md`, `src/app.setup.ts`, and `frontend/vite.config.ts` describe the current implementation. This document remains a design-principles reference, not a current-state inventory.

## 1. Decision

The target frontend stack is:

- **React + TypeScript (TSX)** for the component tree, screen composition, typed props, and local UI state.
- **Vite** as the frontend development server and production bundler.
- **Tailwind CSS** for design tokens, responsive layouts, component states, and RTL/LTR styling.
- **CSS transitions/animations** for restrained transitions and interaction feedback in the first release. The current CSP does not allow inline style attributes; do not add Framer Motion or weaken CSP unless a compatible implementation is demonstrated and security-reviewed.
- **Lucide React** as the single icon set.

Do not replace NestJS, Prisma, PostgreSQL, or the existing API contract as part of this UI migration. The backend remains the source of truth for business rules, authorization, money, membership state, and branch scope.

## 2. Current-state boundary

The original staged-migration assumptions in this document are historical. The current application uses React as the canonical staff dashboard:

- React source is under `frontend/`.
- Vite builds into the generated repository-root `admin-v2/` directory.
- Vite's public base path is `/admin/`.
- NestJS serves the React bundle at `/admin/`; `/admin-v2/` redirects to `/admin/`, and `/` redirects to `/admin/`.
- The legacy plain-JavaScript console is retired; do not use it as a fallback or restore it as a competing UI.
- The backend remains NestJS + Prisma + PostgreSQL and owns business rules, authorization, money, membership state, and branch scope.

Do not follow the historical steps below as a pending cutover plan. Use the current-state audit and the per-feature acceptance gates to determine which workflows are actually operational. A React route or component alone is not proof that its business workflow is complete.

## 3. Conceptual directory target

The tree below is a proposed separation-of-concerns guide, not an exact mirror of the current `frontend/src` layout. Do not reorganize working feature files to match it without a scoped architecture review.

```text
frontend/
  index.html
  src/
    app/
      App.tsx
      router.tsx
      providers/
    api/
      client.ts
      errors.ts
      contracts/
    auth/
      AuthProvider.tsx
      permissions.ts
      session.ts
    components/
      ui/
        Button.tsx
        Card.tsx
        Badge.tsx
        Input.tsx
        Select.tsx
        Dialog.tsx
        DataTable.tsx
        EmptyState.tsx
        LoadingState.tsx
      layout/
        AppShell.tsx
        Sidebar.tsx
        Topbar.tsx
        BranchSwitcher.tsx
    features/
      dashboard/
      members/
      subscriptions/
      attendance/
      finance/
      reports/
      staff/
      audit/
    hooks/
    i18n/
    styles/
      index.css
      tokens.css
    test/
  vite.config.ts
  tsconfig.json
  tailwind.config.ts
  postcss.config.js
admin-v2/              # generated production output; not hand-edited (served at /admin/)
```

The actual module and route names must follow existing backend endpoints and permissions; do not invent endpoints to make a screen easier to build.

## 4. Design language

Use a modern premium operations dashboard: calm, high-contrast, readable, and fast. Claymorphism and glass effects are accents, not the base surface for every control.

### Visual tokens

- Page background: muted neutral surface.
- Main surfaces: white/light cards with clear borders and restrained shadows.
- Brand: use the approved ARIMAS brand palette from the existing product assets; do not introduce arbitrary colors.
- Status colors: semantic success, warning, danger, and informational tokens with text/icon labels, not color alone.
- Radius: large cards may use `rounded-2xl`; controls use a consistent smaller radius.
- Spacing: use a consistent 4px-based scale; dashboard cards should have comfortable padding comparable to `p-5` / `p-6`.
- Typography: Arabic-capable font stack, clear numeric typography, tabular numbers for money and counts.
- Gradients: limited to hero/summary emphasis; never reduce text contrast.
- Glass: only for overlays or selected navigation surfaces; keep content contrast and borders accessible.
- Clay: use soft elevation selectively for a small number of key stat cards; avoid low-contrast inset text and excessive neumorphic controls.

### Responsive layout

- Desktop: collapsible navigation, top bar, branch context, content grid.
- Tablet: compact navigation and adaptive 2-column metric layouts.
- Mobile: single-column content, horizontal-safe tables or deliberate card alternatives, reachable controls, and no hover-only actions.
- Keep branch context visible and unambiguous on every branch-scoped screen.

## 5. RTL and localization

- Arabic is the default locale and root direction is `rtl`; English uses `ltr`.
- Set direction at the application shell from the active locale, not by sprinkling one-off direction overrides.
- Prefer CSS logical properties and Tailwind logical utilities where available (`ms`, `me`, `ps`, `pe`, `start`, `end`) over left/right assumptions.
- Mirror directional icons only when their meaning is directional; do not mirror logos, charts, or non-directional symbols.
- Keep identifiers, phone numbers, email addresses, timestamps, and currency amounts readable with explicit LTR spans where needed.
- Date, number, and currency formatting must come from shared locale-aware formatters; never concatenate currency strings in each screen.
- Every visible string must be translatable; no hard-coded English in a component.

## 6. Component contracts

Create shared components before duplicating patterns:

- `StatsCard`: label, formatted value, optional trend/context, semantic icon, loading and empty states. Never infer financial totals in the browser.
- `DataTable`: typed columns, server pagination/filter/sort, row actions guarded by UI permissions, responsive fallback, accessible headers.
- `MemberCard`: member identity and safe summary only; sensitive member data is shown only where API permissions allow it.
- `BranchContext`: always displays the active branch clearly on branch-scoped screens.
- `BranchSwitcher`: visible inside the dashboard only to OWNER. It displays only branches returned by the authenticated API context and invalidates/refetches all branch-scoped data after a change.
- Every asynchronous screen render is versioned against its branch context. A delayed response from an earlier branch/tab must not overwrite the currently selected view; feature-level requests must also guard shared state against stale results.
- Non-owner staff choose one authorized branch in the authenticated sign-in flow, after credentials are verified and before dashboard entry. Their branch is fixed for the session; no in-dashboard selector is rendered.
- Branch choice is session-scoped, not a cross-session local preference. Clear it on logout/session invalidation; retain it on page reload while the authenticated session remains valid.
- The server remains the security boundary: every API request revalidates actor, branch scope, resource and permission. UI hiding/selection is not authorization.
- `StatusBadge`: semantic state plus text; color is supplementary.
- `MoneyValue`: currency-aware formatting, explicit currency code, no cross-currency aggregation.
- `ConfirmDialog`: destructive actions require explicit confirmation and clear impact text.
- `FormField`: labels, descriptions, validation messages, and accessible input associations.
- `PageHeader`, `EmptyState`, `ErrorState`, `LoadingState`, and `PermissionGate`.

Component permissions improve usability only. Every API operation must continue to enforce authorization and branch scope on the server.

## 7. Motion rules

Use CSS transitions/animations for short, purposeful feedback in the first release. The current NestJS Content-Security-Policy permits same-origin styles but does not authorize inline style attributes; common Framer Motion usage may be blocked. Do not weaken CSP or add an exception for decorative motion. Reconsider an animation library only after a CSP-compatible implementation is demonstrated and security-reviewed.

- Page/section entrance: subtle opacity and small vertical movement.
- Cards: optional restrained `whileHover` elevation on pointer-capable devices only.
- Dialogs/drawers: clear enter/exit transitions.
- Loading: prefer skeletons and progress indicators over decorative animation.
- Respect `prefers-reduced-motion`; reduced-motion mode removes non-essential movement.
- Avoid runtime style injection and inline style attributes unless explicitly compatible with the deployed CSP.
- Avoid spring bounce on dense business screens, tables, financial forms, or attendance operations.
- Never delay a consequential action or imply success before the API confirms it.

## 8. Icon rules

Use `lucide-react` consistently. Typical mappings include `Users`, `ShoppingBag`, `DollarSign`, `CreditCard`, `CalendarDays`, `ChartNoAxesCombined`, `ClipboardList`, and `Settings`. Keep icon size/stroke consistent, add accessible labels for icon-only buttons, and avoid emoji as interface icons.

## 9. API, auth, and security

- The API remains same-origin under the existing NestJS host for the first migration stage.
- Centralize fetch behavior, error parsing, request IDs, and idempotency headers in `frontend/src/api/client.ts`.
- Keep access/session handling encapsulated; do not place access or refresh tokens in URLs, logs, analytics, or persistent browser storage.
- Before changing the current session mechanism, inspect the existing refresh/session lifecycle and preserve logout, rotation, revocation, and 401 behavior.
- Do not treat hidden buttons or client-side route guards as authorization.
- Branch IDs must come from authorized API context and be sent only where the API contract requires them.
- Financial actions must use existing idempotency contracts and backend transaction services; never calculate/post ledger entries in the browser.
- No secrets, database credentials, or privileged API keys in Vite environment variables exposed to the browser.
- Avoid rendering untrusted server strings as HTML.

## 10. Quality gates

Each React workflow is considered operational only when the applicable gates below pass; the canonical React shell is already served at `/admin/`:

1. Reproducible dependency installation with committed lockfile and pinned direct dependencies.
2. TypeScript strict typecheck and production Vite build.
3. Lint and component/unit tests.
4. Playwright tests for login/logout, session expiry, branch switching, permissions, core member/subscription/attendance/finance workflows, and error states.
5. API contract tests confirming no new frontend-only endpoints or bypassed server rules.
6. RTL Arabic and LTR English screenshots at desktop, tablet, and mobile viewports.
7. Keyboard-only navigation, visible focus, accessible labels, contrast checks, and reduced-motion verification.
8. Bundle-size and loading performance budget.
9. Security review of session handling, XSS surfaces, and branch-scoped requests.
10. Routing and deployment checks confirming `/admin/` serves the React build and `/admin-v2/` redirects to the canonical route.

## 11. Historical implementation phases

- **F0 — Foundation:** establish frontend package, lockfile, Vite/React/TypeScript/Tailwind configuration, test tooling, and preview static path.
- **F1 — Design system:** tokens, shell, navigation, locale/direction, shared UI components, auth/API adapters.
- **F2 — Dashboard parity:** migrate dashboard, branch switcher, cards, tables, loading/error/empty states.
- **F3 — Core workflows:** members, subscriptions, attendance, finance, reports, staff, and audit screens, in that order based on verified backend capability.
- **F4 — Hardening:** permissions, RTL/LTR, accessibility, browser tests, responsive checks, and performance.
- **F5 — Cutover:** completed as a historical migration milestone; the old JavaScript console is retired. Do not interpret this phase as pending work.

## 12. Explicit exclusions

- No backend rewrite or API contract changes solely to accommodate frontend preferences.
- No multi-tenant assumptions in the operational core.
- No financial business rules or totals implemented only in React.
- The canonical React route cutover to `/admin/` was completed by PR #119. Any future production route change still requires feature acceptance, passing CI and owner approval.
- No dependency changes without a generated and committed lockfile.
- The legacy plain-JavaScript console was retired by PR #119; do not restore it as a parallel fallback.
