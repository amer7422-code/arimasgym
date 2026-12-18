# UI-FX-01 — Magic UI motion effects

**Status:** proposal in a PR (owner asked on Dec 18: "ثبت اداء Magic UI", then "افحص وأضفها").

## Compatibility check

- Magic UI (https://magicui.design, MIT) is a set of React + Tailwind components copied into an app, not a package.
- The admin interface is React 19 + Tailwind 4 + Vite, so its components fit.
- Its components use the `motion` animation library. `docs/FRONTEND-DESIGN-SYSTEM.md` §1 and §7 say not to add
  Framer Motion until it is shown to work under the Content-Security-Policy (`style-src 'self'`) and is
  security-reviewed. So the chosen components are ported to plain CSS and `requestAnimationFrame`. No new npm
  dependency, no CSP change.

## What was added

| Effect | Magic UI source | Where it shows |
| --- | --- | --- |
| Counting numbers | NumberTicker | Dashboard > today's summary: the four totals count up when they appear. |
| Soft entrance | BlurFade | Dashboard > today's summary cards and quick action cards fade in, one after another. |
| Glowing border | BorderBeam | Dashboard > today's summary cards: a light circles each card in the club's colours (`--club-primary`/`--club-secondary` when the club style is on, the section colour otherwise). |

Code: `frontend/src/shared/magic-ui/` (components, `magic-ui.css`, Magic UI licence notice).

## Settings (owner rule: every button and effect is customizable)

Settings > brand and identity > "المؤثرات الحركية" (Motion effects):

- one main switch, and one switch for each effect;
- kept per person on this device in `localStorage` (`arimas.visual-effects:<userId>`), like the sidebar colour;
  nothing is sent to the server, no migration;
- default: all on;
- the device's "reduce motion" setting always stops the effects, and the screen says so.

## Links to the rest of the app

- The beam follows the club identity colours set in the same Settings screen.
- The numbers are the same `/reports/summary` figures; nothing new is fetched.

## Not done

- A club-wide switch chosen by the owner for every staff member would need a server setting (and a migration).
- No effect on money, permissions, data or API.
