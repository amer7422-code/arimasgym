# ARIMAS GYM — Frontend Design System and React Migration

**Status:** approved architectural direction; implementation is staged behind the existing staff console.  
**Target repository:** `amer7422-code/arimasgym`  
**Canonical baseline:** `main @ 7ed843d9957d1002ac9af485b94188a5d65a9c73`  
**Status:** architectural decision only; no React application or runtime changes are included in this document.

## 1. Decision

The target frontend stack is:

- **React + TypeScript (TSX)** for the component tree, screen composition, typed props, and local UI state.
- **Vite** as the frontend development server and production bundler.
- **Tailwind CSS** for design tokens, responsive layouts, component states, and RTL/LTR styling.
- **CSS transitions/animations** for restrained transitions and interaction feedback in the first release. The current CSP does not allow inline style attributes; do not add Framer Motion or weaken CSP unless a compatible implementation is demonstrated and security-reviewed.
- **Lucide React** as the single icon set.

Do not replace NestJS, Prisma, PostgreSQL, or the existing API contract as part of this UI migration. The backend remains the source of truth for business rules, authorization, money, membership state, and branch scope.

## 2. Current-state constraint

The current staff console is a plain browser-JavaScript application in `admin/`, served by NestJS from the same origin at `/admin/`. The root route redirects to that console. The root package is currently a NestJS/API package and has no React, Vite, Tailwind, Framer Motion, or Lucide React dependencies.

Therefore this is an incremental migration, not a blind replacement:

1. Keep `/admin/` operational as the fallback while the React app is built and verified.
2. Build the React app in a separate `frontend/` source directory.
3. Emit production assets to a separate `admin-v2/` output directory; never let a Vite clean build delete `admin/`.
4. Serve the preview at `/admin-v2/` on the same API origin to avoid unnecessary CORS and cookie/token transport changes.
5. Complete feature parity, accessibility, API-contract, browser, and mobile viewport checks before switching the default `/admin/` route.
6. Retain a documented rollback path to the legacy console until the React console has passed production acceptance.

## 3. Directory target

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
admin/                 # current fallback until parity is accepted
admin-v2/              # generated production output; not hand-edited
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

### UI-KIT-01 status (shared components in `frontend/src/shared/ui/`)

Implemented (no database or API change):

- `DataTable.tsx`: typed columns, per-column sort (`aria-sort`, empty values last), browser paging (`pageSize`) or server paging (`pagination`), `hidden` columns, loading/empty states, phone card layout (`data-label`). Used by Audit, Leads and the import error list.
- `ConfirmDialog.tsx`: `askConfirm(message, tone)` returns a promise; `<ConfirmHost />` in the app shell draws the window (`role="alertdialog"`, Escape = no, Cancel focused for `danger`). Without a host it falls back to the browser box. Every former `window.confirm` call now goes through it.
- `StatusBadge.tsx`: no second badge. It re-exports the UI-DS-02 `StatusBadge` from `Controls.tsx` and adds `statusTone()`, the fixed meaning of common status names (ACTIVE green, EXPIRED red, FROZEN and ON_LEAVE blue, PENDING amber, CANCELLED grey) over the five UI-DS-02 tones. Screen tone maps hold tone names, not colour classes.
- `SettingToggleRow.tsx`: label, description, switch (a real checkbox with `role="switch"`), and an optional required/optional choice. Used by Staff screens settings.
- Styles in `uiKit.css` (`kit-switch`, `kit-table`). ConfirmDialog and the DataTable pager use the UI-DS-02 `Button`.

Planned: member chip and money/date values (money display waits for an owner decision on its rules). Icons stay with the icon registry (`AppIcon` and its successor).

### UI-KIT-02 status (screen layouts)

Owner's rule (Dec 17): every button and field can be turned on or off, and every field made required or optional, from Settings, now and in later features. Implemented with one migration (`screen_layouts`, one row per screen, needs the owner's approval before it reaches production):

- Server: `src/screen-layouts/screen-layouts.ts` is the registry. Each screen lists its fields (`HIDDEN` / `OPTIONAL` / `REQUIRED`, with the modes it allows), buttons and table columns (`SHOWN` / `HIDDEN`), their defaults, and the existing organization-level settings permission that may change it. No permission is added. `GET /screen-layouts` is open to all staff and returns every screen with `canManage`; `PUT /screen-layouts/:screen` checks that permission and every key, and is audited (`SCREEN_LAYOUT_UPDATED`). A missing row or key is the default, so an empty table changes nothing. A screen's own service enforces what is required by calling `loadScreenLayout()` in its transaction.
- App: `shared/screenLayout/screenLayouts.ts` (`useScreenLayout(screen)`, `isShown`, `fieldShown`, `fieldRequired`, and the labels Settings shows) and `features/settings/ScreenLayoutPanel.tsx`, one Settings page per screen drawn from those labels.
- First screen: Leads. Source and follow-up date fields (hidden, optional or required, with required enforced by `POST /leads` for the screen's own form, not for invitations), the follow-up, convert and lost buttons, and the source and follow-up date columns. Settings > Customers and registration > Customise the leads screen, with `subscription.settings.manage`.
- To add a screen: add its items to the server registry and its labels to `SCREEN_CATALOG`, read `useScreenLayout()` on the screen, enforce required fields in its service, and add its Settings entry.
- The add-member screen keeps its earlier layout (`subscription_settings.add_member_layout`, MEM-ADD-005).

### UI-KIT-03 status

Implemented (no database or API change):

- `FormField`: not a new component. The UI-DS-02 fields in `Controls.tsx` (`TextField`, `SelectField`, `TextAreaField`, `CheckboxField`) already carry label, help text, error and required state; use them.
- `Tabs.tsx`: `Tabs` (one Tab stop, arrow keys move and select and are mirrored in Arabic, Home and End, optional count, `hidden` and `disabled` per tab, `underline` or `pill` look) and `TabPanel` (the one panel linked to the selected tab). Used by Staff leave and Member follow-ups.
- `SearchField.tsx`: `SearchField` (magnifier, clear button once typed, Escape clears, keeps `type="search"`) and `FilterBar` (`role="search"` box for a screen's search and filters, with one reset button that shows how many filters are set). SearchField is used by Packages, Categories, Products, Orders, WhatsApp templates and Services; FilterBar by Packages.
- `Toast.tsx`: `notify(message, { tone, duration })` and `<ToastHost />` in the app shell. Success and info close after 5 s, warnings after 8 s, errors stay until closed; at most three show, and the same message is not shown twice. Without a host nothing shows, so keep errors inline on screens. Staff leave uses it for its saved messages.
- `Drawer.tsx`: side panel (labelled dialog, optional description and pinned footer) that opens at the reading-end side and takes the full width on phones. It shares `dialogFocus.ts` (focus on open, Tab kept inside, Escape closes, focus returns) with `Modal`, whose behaviour is unchanged. Not yet used by a screen.
- Styles in `uiKit.css` (`kit-search`, `kit-drawer`, `kit-toast`); the slide and rise animations are off under reduced motion.

The `hidden` and `required` inputs on these components are where the UI-KIT-02 settings store will plug in, so a screen can drop a tab, filter or field that Settings switches off.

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
- UI-FX-01 (Dec 18, owner asked for Magic UI): three Magic UI effects live in `frontend/src/shared/magic-ui/`, ported to CSS transitions/keyframes and `requestAnimationFrame` with no animation library, so the rule above on Framer Motion still holds. Each effect has its own switch in Settings (per person, per device) and stops under reduced motion. See `docs/features/UI-FX-01-magic-ui-effects.md`.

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

The React frontend is not ready to replace the current console until all gates pass:

1. Reproducible dependency installation with committed lockfile and pinned direct dependencies.
2. TypeScript strict typecheck and production Vite build.
3. Lint and component/unit tests.
4. Playwright tests for login/logout, session expiry, branch switching, permissions, core member/subscription/attendance/finance workflows, and error states.
5. API contract tests confirming no new frontend-only endpoints or bypassed server rules.
6. RTL Arabic and LTR English screenshots at desktop, tablet, and mobile viewports.
7. Keyboard-only navigation, visible focus, accessible labels, contrast checks, and reduced-motion verification.
8. Bundle-size and loading performance budget.
9. Security review of session handling, XSS surfaces, and branch-scoped requests.
10. A rollback test confirming the legacy `/admin/` console remains deployable until cutover.

## 11. Implementation phases

- **F0 — Foundation:** establish frontend package, lockfile, Vite/React/TypeScript/Tailwind configuration, test tooling, and preview static path.
- **F1 — Design system:** tokens, shell, navigation, locale/direction, shared UI components, auth/API adapters.
- **F2 — Dashboard parity:** migrate dashboard, branch switcher, cards, tables, loading/error/empty states.
- **F3 — Core workflows:** members, subscriptions, attendance, finance, reports, staff, and audit screens, in that order based on verified backend capability.
- **F4 — Hardening:** permissions, RTL/LTR, accessibility, browser tests, responsive checks, and performance.
- **F5 — Cutover:** switch default route only after acceptance, preserve legacy rollback for an agreed observation window.

## 12. Explicit exclusions

- No backend rewrite or API contract changes solely to accommodate frontend preferences.
- No multi-tenant assumptions in the operational core.
- No financial business rules or totals implemented only in React.
- No production route switch before feature parity and passing CI.
- No dependency changes without a generated and committed lockfile.
- No removal of the legacy console until the replacement has passed acceptance and rollback has been verified.
