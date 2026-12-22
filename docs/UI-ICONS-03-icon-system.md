# UI-ICONS-03: the icon system (owner, 18 Dec)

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
2. Next: give the remaining standalone icons on each screen an IconFrame or registry name, screen by screen, starting
   with the dashboard (after the motion work there is merged) and the KPI cards (they read the registry by alias).
3. Controls (arrows, chevrons, close, add, edit, save, search, the loading spinner) stay neutral on purpose: they are
   actions, not concepts, and colouring them would compete with the content.
