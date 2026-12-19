# LIVE-SYNC-01 / UI-MOTION-01 — automatic refresh, offline behaviour and interface motion

Status: **Live** (#243, Dec 18, 2026). UI-MOTION-02 kinetic motion below is on branch `claude/kinetic-motion`. Frontend only; no API, schema or migration change.

## Owner decisions (Dec 18, 2026)

- Asked: remove manual refresh buttons; automatic and near-realtime updates (optimistic changes with rollback,
  background revalidation, refetch on focus and reconnect); a subtle sync indicator; screens that open from
  the cache when offline; cascading skeleton reveal (~60 ms); a calm offline banner with automatic retry backoff;
  a consistent motion system (screen fade, cascade, press feedback, skeleton-to-data crossfade), always respecting
  `prefers-reduced-motion`; preserve RBAC, API contracts, types and RTL.
- Privacy decision (owner's choice "كود التطبيق فقط"): **only the app's code is kept on staff devices**. No member,
  payment or other personal data is stored for offline use. Data shown offline is what was already loaded in the
  open page.
- Standing rules applied: every new behaviour has its own switch in Settings; features link to each other.

## What changed

| Area | Behaviour |
| --- | --- |
| Manual refresh buttons | Removed from 17 screens (list below). Error "retry" links stay, because they appear only after a failure. |
| Background refresh | `useAutoRefresh` re-runs each screen's own quiet reload every 15/30/60/120 s (default 30) while the tab is visible and online, when the staff member returns to the tab, and when the connection returns. It pauses while a form, dialog or row editor is open, so no typed value is replaced. |
| Quiet reload | Keeps what is on screen, shows no spinner, never cancels a reload the staff member started, and clears only its own "could not load" message — never a refused change's message. |
| Optimistic changes | Archive/restore of products and marking notifications read show at once and are undone if the server refuses. Money (payments, refunds, sales, payroll) and check-ins stay server-confirmed on purpose. |
| Connection | The API client marks a request that never reached the server (status 0, Arabic message) and the sync store probes `/health/live` with waits of 2, 4, 8, 16, 30, then 60 s. On an answer every registered screen catches up. |
| Offline open | Lazy screens' code is prepared in the background after sign-in; a code-only service worker (`/admin/sw.js`, scope `/admin/`) keeps the console page and `/admin/assets/*`, never any API address. A screen whose code is missing waits for the connection and opens by itself. |
| Loading | `LoadingState` and the lazy-screen fallback are shimmer skeletons revealed row after row; offline they say they are waiting for the connection. |
| Motion (CSS only) | Screen fade (220 ms), cascade 60 ms apart (first 12 items), press feedback (scale 0.97), fade from skeleton to data, and a soft dim of the screen while offline. All off under `prefers-reduced-motion`. No JavaScript animation library (CSP `style-src 'self'` and the design system's rule on Framer Motion). |
| Settings | Settings > General > "التحديث التلقائي والاتصال": 10 switches and the interval, per staff member per device (localStorage `arimas.live-sync:<userId>`, switches only). Turning off "تجهيز الشاشات للعمل دون اتصال" unregisters the worker and deletes its code copies. |

Screens without the manual button now: Administration, Audit, Cash, Dashboard summary, Attendance, Leaves,
Payroll, Invoices, Leads, Member activity timeline, Membership policies (list), Packages, Reports, Roles,
Staff directory, Store orders, Store products.

## UI-MOTION-02 — kinetic motion (Dec 18, 2026)

Owner asked (after #243 went live): replace the plain fades of opening, offline and reconnect with kinetic motion
(short glide, slight scale settle, soft blur only during the move, spring-like settling, RTL-aware); stagger rows,
cards and figures 50-70 ms; shared-layout motion for tabs, period switchers, progress bars and cards when data
updates; numbers that count instead of snapping; keep RTL, RBAC, API contracts, the code-only privacy rule and
`prefers-reduced-motion`.

| Area | Behaviour |
| --- | --- |
| Screen opening | Glides 14 px in from the reading direction (from the right in Arabic, the left in English) with a 0.985 scale settle and a 2 px blur that clears, 320 ms on a gentle spring curve (CSS `linear()` spring, `cubic-bezier` fallback). |
| Rows, cards, figures | Rise 10 px with a 0.98 scale settle and a blur that clears, 60 ms apart (first 12). Counter cards (subscription register, packages) and the dashboard's per-branch figures now cascade too. |
| Loading to data, offline open | What replaces a skeleton (also a screen opened while offline) rises into place instead of a flat crossfade. |
| Reconnect | For 900 ms after the connection returns, the screen settles back (6 px, 0.985, colour and blur returning) with a light sheen passing over it in the reading direction; rows and cards on screen settle again one after another (Web Animations API, so the normal entrance never replays). |
| Choice highlight | When a tab, period switcher or other choice button changes (`aria-pressed`, `aria-selected`, `aria-current`), a soft highlight slides from the old choice to the new one, like Framer Motion's `layoutId`. One observer for the whole app, so every existing switcher gets it without changes. |
| Cards that move | `useFlip()` (FLIP with the Web Animations API): counter cards that change order, size or width glide to their new place. |
| Numbers | `AnimatedValue` counts a displayed figure from its old value to the new one in 700 ms (keeps Latin or Arabic-Indic digits, separators, decimals and the text around the number); counter cards and dashboard per-branch figures use it. The dashboard's NumberTicker now counts on from the value shown instead of restarting from zero after a refresh. |
| Progress bars | The repo has none that show data (the dashboard hero's indicator already moves with time), so there was nothing to change. |
| Settings | Four more switches in the same Settings page: Kinetic motion (off returns to the UI-MOTION-01 fades), Reconnect motion, Sliding tabs and cards, Counting numbers. |
| Guardrails | No library added (the design system keeps Framer Motion out; Web Animations and CSS only, CSP unchanged). Only transform, opacity and filter move, so layout never shifts. Nothing new is stored on the device besides the four switches. Everything stops under `prefers-reduced-motion`. |

Browser tests: the settings-menu helper now moves the pointer off the sidebar before clicking, as the member import
test already did; the click that opens settings leaves the sidebar hover-expanded over the settings menus.

## Backend gaps for true realtime

1. No push channel: the server has no WebSocket or Server-Sent Events. Today's updates are polling (default 30 s)
   plus focus/reconnect. A per-branch SSE stream (for example `GET /events?branchId=`), authenticated and branch
   scoped, would let screens refresh the moment something changes. It needs an auth design for long-lived
   connections (the access token is a header today) and Render's connection limits — an owner decision.
2. No change markers: list endpoints return full pages. `updatedSince`/ETag support would make each poll cheaper.
3. No server-side optimistic contract: optimistic UI is limited to idempotent, reversible actions. Wider use needs
   idempotency keys on those endpoints (money and registration already have them).
4. A club-wide default for these switches would need a settings row and a migration (owner approval).

## Files

New: `frontend/public/sw.js`, `frontend/src/shared/liveSync/*` (preference, sync store, hook, skeletons, status,
settings, lazy screens, offline shell, optimistic, load-error helpers, CSS, tests), this document.
Changed: `App.tsx`, `main.tsx`, `api/client.ts`, `shared/ui/Primitives.tsx`, `shared/NotificationBell.tsx`,
`features/settings/SettingsPage.tsx` and the 17 screens above.

Likely overlap: `DashboardPage.tsx` with PR 241 (different lines: the refresh button and the summary loader).
