# ARIMAS GYM — UI-02 Design System Specification

**Work item:** UI-02  
**Date:** 2026-12-07 (current-state reconciliation added 2026-12-09)  
**Depends on:** UI-002 Dashboard Information Architecture (stacked on PR #89)  
**Status:** Original design specification; React runtime and core workspaces are now implemented and canonical at `/admin/` after PR #119. Full design-system/accessibility acceptance remains a separate quality gate.  
**Product boundary:** One organization with multiple branches. NestJS API remains authoritative; the React console is canonical at `/admin/` and `/admin-v2/` redirects to it.

 > This document originally defined contracts before implementation. React/Vite/Tailwind now exist in `frontend/`; the notes below describing the pre-implementation repository are historical unless explicitly updated.

## 1. Objectives and non-goals

### Objectives
- Establish one visual and interaction language across role-aware dashboard workspaces.
- Make Arabic RTL the first-class default and English LTR a supported locale.
- Define reusable component behavior before individual screens are migrated.
- Preserve existing API, permission, branch-scope, financial and session contracts.
- Make loading, empty, error, forbidden, validation and success states consistent.
- Support desktop, tablet and mobile without hiding essential actions behind hover.

### Non-goals
- No backend rewrite or new endpoint solely for frontend convenience.
- No new permissions or client-side authorization model.
- No visual-only placeholder pages for planned domains.
- No replacement or deletion of `/admin/`.
- No brand color/font guesses where approved brand assets have not been verified.
- No adoption of old React branches or unreviewed component libraries.

## 2. Existing design decisions to preserve

The existing `docs/FRONTEND-DESIGN-SYSTEM.md` records React + TypeScript + Vite + Tailwind and Lucide React as the target direction, with a separate `frontend/` source and `admin-v2/` build output. Although Framer Motion was considered in an earlier draft, the first release uses CSS transitions/animations only: the current Content-Security-Policy allows same-origin styles but not inline style attributes. Do not add an animation runtime or weaken CSP; reconsider a library only after a CSP-compatible implementation is demonstrated and security-reviewed.

At the time this specification was written, the UI was served from `admin/` as browser JavaScript and no React/Vite workspace existed. This is historical: React is now canonical at `/admin/` after PR #119.
1. Keep current `/admin/` routes and assets intact.
2. Build new source only under `frontend/`.
3. Build output only to `admin-v2/`; verify the bundler cannot clean `admin/`.
4. Serve preview on the same origin at `/admin-v2/`.
5. Do not switch the default route until feature parity, security, browser, accessibility, responsive and rollback gates pass.

## 3. Design principles

1. **Task-first:** organize screens around employee work, not database tables.
2. **One source of truth:** backend owns business state, calculations, permissions and branch scope.
3. **Explicit context:** every branch-scoped screen identifies the active branch.
4. **Progressive disclosure:** show essential information first; reveal advanced details in context.
5. **Predictable interaction:** common controls behave the same across domains.
6. **Accessible by default:** keyboard, focus, labels, contrast and reduced-motion are baseline requirements.
7. **Bilingual correctness:** layout direction and formatting derive from locale, not scattered CSS patches.
8. **No false success:** a mutation is successful only after an authoritative server response.
9. **Resilient operations:** errors and provider outages must not make core workflows unusable.
10. **Measured consistency:** shared components are used when they improve consistency, not to force every screen into one template.

## 4. Visual foundations and token contract

Use semantic tokens rather than hard-coded color values in feature components. Resolve actual brand values by inspecting approved ARIMAS logo/brand assets before implementation. Until that evidence is reviewed, do not invent a replacement palette.

### 4.1 Required token groups

| Token group | Required semantic tokens | Usage |
|---|---|---|
| Brand | brand-primary, brand-primary-hover, brand-on-primary, brand-subtle | Primary actions and restrained brand emphasis |
| Surfaces | canvas, surface, surface-raised, surface-muted, surface-inverse | Page, cards, overlays and muted areas |
| Text | text-primary, text-secondary, text-muted, text-inverse, text-disabled | Readable hierarchy |
| Borders | border-default, border-strong, border-subtle, focus-ring | Separation and keyboard focus |
| Status | success, warning, danger, info + on-status variants | Status and feedback; never color alone |
| Interaction | action-hover, action-pressed, action-disabled, selection | Interactive states |
| Data visualization | chart-series-1..N, chart-grid, chart-axis, chart-tooltip | Charts with non-color distinctions where possible |
| Elevation | shadow-card, shadow-popover, shadow-dialog | Restrained depth |
| Radius | radius-control, radius-card, radius-dialog, radius-pill | Consistent geometry |
| Spacing | space-1..space-12 | 4px-based spacing scale |
| Typography | font-arabic, font-latin, text-xs..text-2xl, line-height tokens | Locale-aware readable text |
| Motion | duration-fast, duration-standard, easing-standard | Consistent non-essential motion |

### 4.2 Rules
- Feature code consumes semantic tokens; it must not embed arbitrary hex colors.
- Status badges always include text (and optionally an icon); color is supplementary.
- Text and control contrast must meet WCAG 2.2 AA targets.
- Use tabular numerals for money, quantities, counts and identifiers where appropriate.
- Use consistent spacing based on a 4px grid; avoid arbitrary one-off spacing.
- Avoid gradients, glass and clay effects on dense operational forms and tables. Use them only as restrained decoration after contrast testing.
- Dark theme is a future theme variant; do not block the first accessible light theme on an unverified dark palette.

## 5. Typography, locale and direction

- Arabic is the initial default locale and application direction is `rtl`.
- English uses `ltr`; direction is set once at the application shell from the active locale.
- Verify the selected font stack against Arabic glyph coverage, weights, numerals and rendering on iOS/Android/Windows before locking font files.
- Every user-facing string belongs in locale dictionaries; no feature-specific hard-coded language strings.
- Use shared `Intl` formatters for dates, numbers and currency.
- Monetary values always carry an explicit currency code/symbol and do not aggregate across currencies without an approved conversion contract.
- Keep phone numbers, email addresses, member IDs, invoice IDs, timestamps and machine identifiers directionally isolated (e.g. LTR spans) inside RTL content.
- Prefer CSS logical properties (`margin-inline`, `padding-inline`, `inset-inline`, `text-align: start`) and logical Tailwind utilities where supported.
- Mirror only directional icons whose meaning changes with direction. Do not mirror logos, charts or non-directional icons.
- Date/time formatting uses the branch timezone where the business record is branch-local; the user locale controls display format, not the stored instant.

## 6. Application layout contracts

### 6.1 AppShell
Owns:
- authenticated session state adapter;
- locale and direction;
- selected branch context;
- responsive sidebar state;
- topbar;
- route outlet;
- global notifications surface;
- global error boundary.

Must not own business data caches for every feature or duplicate backend entities.

### 6.2 Sidebar
- Domain-grouped navigation follows the approved UI-002 tree.
- Collapsible on desktop; compact/drawer behavior on tablet/mobile.
- Items are derived from authenticated permissions and current branch context.
- Hidden navigation is a usability feature only; API authorization remains server-side.
- Planned/unimplemented modules are not shown as working destinations.
- Current feature status must be explicit during migration; do not create dead links.

### 6.3 Topbar and BranchContext
- Displays current user identity and active branch on branch-scoped screens.
- Non-owner staff select an authorized branch in authenticated sign-in and cannot change it inside the dashboard during that session.
- OWNER may change branch using branches returned by the authenticated API.
- Branch choice is session-scoped and cleared on logout/session invalidation.
- A branch change must update the context and force active screen data to be reloaded under the new branch before interaction continues.
- The server validates actor, branch, resource and permission on every API request. A client-selected branch is never a grant.

### 6.4 PageHeader
- Title, concise description, breadcrumbs where navigation depth requires them.
- Active branch/time context when relevant.
- Primary action only when the current user has the matching capability.
- Avoid duplicate page titles or redundant metadata.

## 7. Shared component contracts

| Component | Required contract | Accessibility and state requirements |
|---|---|---|
| Button | intent (primary/secondary/tertiary/danger), size, disabled, loading, type | Native button semantics; loading disables duplicate submission |
| IconButton | icon, accessible name, tooltip optional | Never icon-only without accessible name |
| TextField | label, value, help, error, required, disabled | Label association; error announced; no placeholder-only labels |
| Select | label, options, value, placeholder, error | Keyboard operable; native semantics preferred |
| SearchField | query, debounce policy, clear action | Search label; cancel stale requests where supported |
| DateRange | start/end, timezone context, validation | Clear range semantics; keyboard accessible |
| FormField | label, description, required, error slot | Consistent help/error association |
| Card | surface, padding, optional header/footer | No nested interactive controls with ambiguous semantics |
| StatusBadge | semantic status, visible label, optional icon | Never status conveyed by color alone |
| StatsCard | label, server-provided value, unit/currency, context, loading | No client-derived financial truth; supports unavailable state |
| MoneyValue | amount + currency + locale | Explicit currency; no implicit FX or cross-currency sum |
| DataTable | typed columns, server pagination/filter/sort, row selection/actions | Semantic headers, keyboard access, loading/empty/error states |
| ResponsiveTable | table layout + deliberate narrow-screen alternative | No clipped essential columns or hover-only actions |
| Dialog | title, description, content, actions | Focus trap, initial focus, Escape policy, return focus |
| ConfirmDialog | action summary, consequence, confirm/cancel | Destructive actions require clear consequence text |
| Drawer | title, content, close behavior | Focus management and mobile sizing |
| EmptyState | concise explanation + permitted next step | No fake sample records |
| LoadingState | skeleton/progress + context | Avoid layout shift where practical |
| ErrorState | safe message, retry callback where safe | No raw stack traces or sensitive payloads |
| PermissionGate | permission-derived visibility | Explicitly not a security boundary |
| ActivityTimeline | authoritative event rows | Scope-filtered; distinguish event time and actor |
| RelatedRecords | links to authorized related resources | Each destination rechecks permission and scope |
| Toast/Notice | success, warning, error, info | Announces status; does not replace inline validation |
| Breadcrumbs | route ancestry | Current page announced; not a substitute for page title |

Components must remain small and composable. A component is not added to the shared library merely because it appears twice; confirm that behavior and semantics are genuinely shared.

## 8. Standard screen composition

A page may use the following regions as appropriate; no screen is required to include all of them:

1. Breadcrumb and PageHeader.
2. Context strip (branch, date range, status).
3. Page actions.
4. KPI strip only when a correct backend contract exists.
5. Search/filter/sort toolbar.
6. Main content (table, form, calendar, operational workspace).
7. Detail panel or detail route.
8. Related records and activity timeline where authoritative data exists.
9. Loading, empty, forbidden, validation, partial-data and error states.

A page must not show illustrative sample business data in production. Design fixtures must be clearly synthetic and confined to tests/story previews.

## 9. Interaction and data contracts

- API calls use a centralized same-origin client.
- The client attaches authenticated session credentials using the existing backend contract; token lifecycle must be preserved and reviewed before any migration.
- Do not place credentials in URLs, browser logs, analytics or persistent local storage.
- API errors are normalized to typed categories: validation, unauthenticated, forbidden, not found, conflict, rate limited, unavailable and unknown.
- Request cancellation/stale-response protection is required when a user changes search, filter or branch context.
- Mutations show pending state, prevent duplicate clicks, and render success only after server confirmation.
- Use existing idempotency support for financial/subscription/import operations; do not invent client-only idempotency semantics.
- Forms preserve user input after recoverable errors, but clear secrets and sensitive fields appropriately.
- Destructive operations require explicit confirmation and, where the backend contract requires it, a reason.
- The UI never computes balances, journal entries, entitlement decisions, access decisions or financial postings.
- Do not render API-provided strings as HTML.
- Every route/detail request must be independently authorized by the backend.

## 10. Responsive behavior

| Viewport class | Navigation | Content | Data tables |
|---|---|---|---|
| Wide desktop | Expanded/collapsible sidebar | Multi-column where useful | Full table with stable column hierarchy |
| Laptop | Collapsible sidebar | Adaptive grid | Full table with optional column prioritization |
| Tablet | Compact sidebar or drawer | One/two-column adaptive layout | Horizontal scroll only as a fallback; preserve key identifiers/actions |
| Mobile | Drawer navigation | Single-column, stacked actions | Purpose-built card/list presentation for critical workflows; no tiny desktop table |

Responsive acceptance must include at least 360px, 390px, 768px, 1024px and 1440px viewport widths. Test both RTL and LTR. Ensure touch targets are comfortably usable and no critical action requires hover.

## 11. Accessibility acceptance

- WCAG 2.2 AA contrast for text and essential UI.
- All workflows operable by keyboard.
- Visible focus indicator that is not clipped.
- Correct headings, landmarks, labels, table headers and dialog semantics.
- Focus moves into dialogs and returns to the invoking control.
- Error text is programmatically associated with its field and announced.
- Status updates use appropriate live regions without excessive announcements.
- Do not rely on color, position, animation or icon alone.
- Respect `prefers-reduced-motion`.
- Support browser zoom and reflow without loss of content or functionality.
- Test Arabic screen-reader flow and English screen-reader flow before cutover.

## 12. First implementation slice and dependencies

### UI-02 deliverables
1. This specification and component contracts.
2. Brand asset inventory and approved semantic token mapping (blocked until assets are inspected/confirmed).
3. RTL/LTR and locale formatting decisions.
4. Component implementation backlog with acceptance criteria.
5. Visual test matrix and accessibility checklist.

### UI-03 foundation — completed; original checklist retained as historical record
- The isolated `frontend/` workspace with pinned React/TypeScript/Vite/Tailwind dependencies and tests is present.
- The generated React bundle remains isolated under `admin-v2/`; Vite uses `/admin/` as its canonical asset base.
- PR #119 made React canonical at `/admin/` and changed `/admin-v2/` to a compatibility redirect; the legacy plain-JavaScript console was removed.
- The current React application includes Overview, Reception, Members, Leads, Cash, Invoices, Audit, Reports, Import and Administration workspaces.
- This is not proof that every design-system deliverable or accessibility criterion is complete. Grouped navigation is merged in PR #141; URL-addressable workspaces are implemented in open PR #142 (CI #802 passed); shared page primitives are implemented in open PR #143 (CI #807 passed). Continue with incremental component adoption and full RTL/LTR, keyboard, responsive and accessibility acceptance.
- Do not create a second frontend runtime or duplicate backend business logic.

### Dependencies
- UI-001 branch-context behavior must be reviewed and accepted before AppShell implementation.
- UI-002 navigation and role workspace approval is recorded in PR #89.
- Historical migration gate; current catalogs are being reconciled to the post-cutover mainline in UI-00 PR #140.
- Approved brand assets must be inspected before exact color/font tokens are finalized.

## 13. Verification matrix

| Test area | Required coverage | Exit evidence |
|---|---|---|
| Build isolation | Vite clean build leaves `admin/` unchanged | CI filesystem assertion |
| Type safety | Strict TS checks | CI pass |
| Components | Keyboard, loading, disabled, error, empty variants | Component tests |
| RTL/LTR | Shell, tables, dialogs, numbers, identifiers | Browser screenshots + interaction |
| Branch context | owner switch, non-owner fixed session, reload, logout | Playwright + API scope tests |
| Permissions | Hidden action and direct API denial | UI tests + backend tests |
| Responsive | 360/390/768/1024/1440 | Screenshot and interaction suite |
| Accessibility | keyboard, focus, labels, contrast, reduced motion | Automated checks + manual review |
| API behavior | errors, stale request, retry, idempotency | API client tests |
| Regression | existing `/admin/` remains unchanged | Legacy smoke tests |

## 14. Definition of Done for UI-02

- [x] Design principles and semantic token groups defined.
- [x] RTL/LTR and locale rules documented.
- [x] Shared component contracts documented.
- [x] Responsive and accessibility acceptance documented.
- [x] Legacy migration boundary preserved.
- [ ] Approved brand assets inspected and mapped to concrete token values.
- [ ] UI-01 branch-context PR reviewed for complete branch-data invalidation behavior.
- [ ] UI-02 owner approval of this specification.

**Verdict:** UI-02 specification is drafted. It is not a claim that the design system has been implemented in code. UI-03 must not begin until the remaining dependencies and repository build/static-serving constraints are verified.
