# UI-ICONS-03: the icon system (owner, 18 Dec)

> **Companion file:** This document defines the **design rules and architecture** of the icon system. For the generated list of all 162 icons used in `frontend/src/`, see [`UI-ICONS-03-icon-inventory.md`](./UI-ICONS-03-icon-inventory.md).

The owner's reference image sets the look for every icon in the app: soft squircle tiles with a gentle gradient and
depth, solid drawings with rounded corners, a dark drawing on warm amber tiles and a white one on saturated tiles,
and a small dark counter such as "+3". This page builds on `UI-ICONS-02-icon-rules.md` (which icon gets a tile, a
white tile or no tile, and the job colours) and stays the rule for future screens.

## Where things live

| File | What it holds |
| --- | --- |
| `frontend/src/shared/ui/AppIcon.tsx` | The registry: every concept's drawing, colour and drawing colour (ink), the aliases, the club colour allowlist. |
| `frontend/src/shared/ui/solidGlyphs.tsx` | The eight solid reference drawings, drawn as plain SVG (lucide-react has no solid set; no new package). |
| `frontend/src/shared/ui/IconFrame.tsx` | The squircle tile for icons that stand on their own: sizes, counter, fallback, club colour. |
| `frontend/src/shared/ui/appIcon.css` | The tile look, contrast, depth, the bolder outline weight and the job colours. |
| `docs/UI-ICONS-03-icon-inventory.md` | Every lucide drawing the app imports and how the system covers it. |

## The eight reference concepts

| Registry name | Aliases | Drawing | Tile colour | Drawing colour |
| --- | --- | --- | --- | --- |
| `notes` (also `reports`) | clipboardList, clipboard | solid clipboard with three lines | `#5546d8` | white |
| `notifications` | bell | solid bell with clapper | `#f5a524` | dark brown `#3b2f0b` |
| `complaints` | alertTriangle, triangleAlert, warning | solid rounded triangle with "!" cut out | `#e23a4d` | white |
| `suggestions` | lightbulb, ideas | solid bulb with a tick cut out and base lines | `#2273da` | white |
| `ratings` | star, favorites | solid rounded star | `#d4540a` | white |
| `growth` | trendingUp, trend, average | thick zig-zag arrow | `#168747` | white |
| `checkins` (also `staffAttendance`) | userCheck, attendance | solid person with a tick badge | `#0b8780` | white |
| `subscriptions` | ticket | solid ticket with perforation | `#6d46dc` | white |

Each colour keeps at least 3:1 contrast between the drawing and the middle of its tile (WCAG 1.4.11); the unit test
`IconFrame.test.tsx` checks it. A new hex colour picks its drawing colour by the same check (`inkForTone`).

## Using it

- A standalone icon (KPI card, alert or empty-state header, menu tile, counter): `<IconFrame name="ratings" size="md" />`.
  Sizes: `sm` 28px, `md` 40px, `lg` 56px. `count={3}` shows "+3" (99+ above 99) with even digits; when the frame is
  announced (`aria-label`), put the count in the label.
- A section or page icon in a list: `<AppIcon name="members" variant="badge" />` (as before; now with the depth and
  contrast rules).
- An icon in a button, row or table: `<AppIcon name="..." />` or a lucide drawing; it keeps its size, takes its job
  colour, and is drawn a little bolder.
- A name the registry does not know shows the neutral fallback tile (`fallback`), or the drawing passed as `icon`.
- A club's own colours: `setClubIconAccents(clubId, { ratings: '#ffb020' })` and `<IconFrame clubId={...} />`. Only the
  names in `CLUB_RECOLOURABLE_ICONS` can change, and only to a hex colour; anything else is dropped.

## Where it shows

The drawings change everywhere. The colours, gradient and depth show in the liquid glass colour style while the
"colourful section icons" switch is on, as the owner chose on 18 Dec; in other styles and with the switch off, tiles
are calm grey and drawings take the text colour.

## Migration batches

1. This batch: registry, solid drawings, IconFrame, contrast and depth rules, bolder outlines everywhere, sidebar and
   settings icons (through the registry), the notifications bell and its panel, the reference concepts for the KPI cards.
2. UI-ICONS-04 (22 Dec 2026, branch `claude/ui-icons-04-batch-2`): the remaining standalone icons inside the app shell.
   - Empty states (`EmptyState` in `Primitives.tsx`) and the confirm window's header icon (`ConfirmDialog.tsx`) take the
     white tile; one change covers every screen that uses them.
   - Notification cards are alerts: their icon sits on a white tile with a hairline (CSS only, `appIcon.css`).
   - WhatsApp settings card headers and the staff menu's "switch account" tile take the white tile.
   - The auto refresh settings panel header asks the registry (`liveSync`), like the other settings panels.
   - The four store page headers (categories, point of sale, products, orders) show their registry section badge, so
     the header and the sidebar draw the same icon (products now shows the package drawing, as in the sidebar).
   - Ten newer drawings get a job colour (award, heart, thumbs-up, smile: rewards; circle-help, map-pin, earth:
     information; message-square, inbox: messages). lucide-react draws an import under its current name (HelpCircle
     as circle-help, Globe2 as earth), so a job rule lists both names.
   - Fix: the "coloured surface" rule matched `bg-emerald-50` and `bg-rose-50` through `bg-emerald-5` and `bg-rose-5`,
     so drawings on pale tiles (the WhatsApp summary and automations headers) lost their job colour.
   - Left as they are on purpose: the sign-in, choose-branch and change-password screens (they show before the app
     shell, where the club's colour style is not applied yet); the reception and leads screens (open PRs #258 and #287
     change those files; their icons follow in a later batch); the log-out tile (a solid red action); avatars and
     photo placeholders; icons on dark or coloured surfaces such as the WhatsApp page hero.
   - Everything follows the same Settings switch as before ("أيقونات الأقسام الملوّنة" in Settings > brand and identity),
     and only in the liquid glass colour style. No size, spacing or layout changes; no new setting or database change.
2b. UI-ICONS-05 (22 Dec 2026): the leads screen's "add a lead" card header takes the white tile, now that the screen
   layout work (#287) on that file has merged. The reception screen follows once #258 is settled.
2c. UI-ICONS-06 (22 Dec 2026): the reception screen's check-in card header takes the white tile (one line, outside the
   lines #258 changes). The status dots in the check-in history are row icons and keep their colours.
2d. UI-ICONS-07 (22 Dec 2026): secondary icons on white. `IconFrame` gets `variant` (`solid-surface`, the default, or
   `white-surface`), `role` (the job colour from `SECONDARY_GLYPH_MAP`) and `badgeCount`. Every small icon button
   (`.icon-button`, about 45 in the app) becomes a white squircle with a light slate hairline in the liquid glass style;
   its size, corner and drawing stay. A new switch under the colour switch turns secondary tiles off for a person on a
   device. Icons in table cells and list rows that are not buttons move screen by screen in the next batches.
2e. UI-ICONS-08 (22 Dec 2026): section headings that start with an icon (24 today: add member, staff, roles, services,
   payments and others) show that icon on a small white squircle with the light slate hairline, in its job colour. CSS
   only (`appIcon.css`), so future headings follow it too. Icons inside text, labelled buttons, alerts and labels stay
   plain drawings in their job colour: the owner's rule keeps tiles out of tight places. The sidebar, dark surfaces and
   the "white tiles for secondary icons" switch turned off keep plain icons.
2f. UI-ICONS-09 (22 Dec 2026): 18 new solid drawings in `solidGlyphs.tsx` (26 in all), in the same soft rounded
   style, for the concepts the app uses most. 61 files now import them under their lucide names from
   `solidGlyphs.tsx`, and the main section tiles (home, members, add member, cash, payroll, roles, bookings, shift
   planner, products, orders, invite a friend, branches, WhatsApp numbers, subscriptions) use them too. Controls and
   rarer drawings stay lucide outlines, drawn a little bolder.
2g. UI-ICONS-10 (22 Dec 2026): 22 more solid drawings (48 in all) and 4 earlier ones under more lucide names; 43
   files import them from `solidGlyphs.tsx`, and the follow-ups, plans, invoices, my attendance and WhatsApp
   messages tiles use them. All icon colours are a little more vivid (see the rules document).
2h. UI-ICONS-11 (22 Dec 2026): 27 more solid drawings (77 in all); 28 files import them, and every section tile
   that stands for a thing (expiring, import, add package, categories, sale point, templates, WhatsApp settings,
   add staff, shift templates, trainer, audit, administration, policies, services, branding) is now solid. Tiles
   that stand for an action (leads handshake, sliders, repeat, activity, refresh, layout panels) stay outlines.
2i. UI-ICONS-12 (22 Dec 2026): all 82 icon colours set to one lightness and one colour strength, so no tile or
   job colour looks stronger or paler than another (see the rules document).
2j. UI-ICONS-13 (22 Dec 2026): the last 50 drawings (131 lucide names in all), actions included (edit, delete,
   save, search, download, upload, copy, view, sign in and out, pause, play). 64 files import them. Only stroke
   controls stay lucide outlines, and a test fails any new icon that is not in the solid registry.
3. Controls (arrows, chevrons, close, add, the loading spinner) stay neutral on purpose: they are
   actions, not concepts, and colouring them would compete with the content.
