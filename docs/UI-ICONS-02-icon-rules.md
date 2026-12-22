# UI-ICONS-02: icon rules for every current and future screen

Status: owner-approved direction (owner, 18 Dec 2026, in the icons task): "apply this design to all current and
future system icons, pick each icon's drawing by its operational job; other icons get a white background", then
"standalone icons only" for the white tiles.

Driver: Claude. Builds on UI-ICONS-01 (PR #246).

## The rules

These apply in the liquid glass colour style while the person's "colourful section icons" switch is on
(Settings > Brand and identity > Section icons). Every other colour style, and the switch turned off, keep icons in
one colour, as before.

| Where the icon is | How it looks | How to write it |
|---|---|---|
| Section or page icon (sidebar, phone menu, dashboard quick actions, settings rows, page headers) | Flat squircle in the section colour, one smooth gradient, white drawing, no glossy shine or glow | `<AppIcon name="…" variant="badge" />` |
| Standalone icon (card or panel header, menu tile, empty state) | White squircle with a hairline, drawing in the colour of its job | `<AppIcon name="…" variant="tile" />`, or add the class `app-icon-tile` to an existing tile |
| Secondary icon (small icon button, table cell, list row) | White squircle with a light slate hairline (`border-slate-200` at 90%) and a faint shadow; the drawing in the colour of its job (UI-ICONS-07, owner, 22 Dec) | `<IconFrame name="…" variant="white-surface" role="…" />`, or the `icon-button` class, which takes the white tile on its own |
| Icon at the start of a section heading (h1 to h4, details summary) | Small white squircle with the same hairline, drawing in its job colour (UI-ICONS-08) | Nothing to write: `appIcon.css` draws the tile for any heading that starts with a lucide icon |
| Icon inside text, a wide button with a label, or a place too tight for a tile | No tile and no size change; the drawing takes the colour of its job | Use the lucide icon as usual; `appIcon.css` colours it by its name |

- Pick the drawing for what the item does: a bell for alerts, a triangle for warnings, a bin for deleting, a wallet
  for cash, a calendar for dates.
- A new page or setting gets one entry in `frontend/src/shared/ui/AppIcon.tsx` (drawing and section colour); screens
  ask for it by name and never import the drawing directly.
- An icon that already sets its own text colour, or sits on a dark or coloured surface (primary buttons, the
  sidebar, section tiles), keeps its colour.
- Sizes, spacing, layouts, typography and theme colours never change for icons.

## Colours by job (inline icons)

| Job | Colour | Examples |
|---|---|---|
| Danger, errors, delete | `#bf5449` | circle-alert, triangle-alert, trash-2, ban, user-x |
| Alerts and waiting | `#a76b15` | bell, bell-ring, hourglass, pause |
| Done, approved, growth | `#19905f` | check, circle-check, badge-check, activity, chart-column |
| Money and sales | `#198d80` | banknote, wallet, credit-card, receipt, shopping-cart |
| Information and ideas | `#1883b8` | info, lightbulb, sparkles, qr-code, snowflake |
| Rewards and highlights | `#bb5b26` | star, crown, gift, ticket, zap |
| Records and lists | `#746bc9` | clipboard-list, file-text, scroll-text, tags, package |
| People | `#198d7c` | users, user-plus, handshake, id-card |
| Time and dates | `#4679cc` | calendar-*, clock, timer, repeat |
| Messages | `#b9527b` | message-*, phone, send, smartphone |
| Security | `#637c9e` | lock, key-round, shield-check |

A drawing not in this table keeps the text colour around it (chevrons, arrows, plus, pencil, search and the like).
To give a new drawing a job colour, add its lucide name to the matching rule in `appIcon.css`.

## UI-ICONS-07: secondary icons on white (owner, 22 Dec 2026)

The owner asked for every current and future icon to follow the "Gradient Squircle Icon System" (iOS-style filled
app icon badges): main cards keep the coloured gradient tile, and secondary icons (tables, small buttons, list rows)
sit on a white squircle with a light hairline, the drawing in the colour of its job.

- `IconFrame` (`frontend/src/shared/ui/IconFrame.tsx`) is the one component for both: `variant="solid-surface"` (the
  default, gradient tile) or `variant="white-surface"` (white tile). `role` picks the job colour from
  `SECONDARY_GLYPH_MAP` in `AppIcon.tsx`; left out, the registry colour is used. `count` (or `badgeCount`) shows a
  near-black counter on a white tile.
- Every job colour keeps at least 3:1 contrast on white. A club's own colour for a concept applies only when it also
  reads on white.
- Drawings come from the registry: the solid drawings in `solidGlyphs.tsx` and the lucide drawings, drawn a little
  bolder. No icon package is added. UI-ICONS-09 (owner, 22 Dec, "ارسمها") added solid drawings for the most used
  concepts (alert, done, information, people, person, add person, wallet, banknote, card, receipt, shield, calendar,
  booked date, building, package, gift, phone, dashboard). They are exported from `solidGlyphs.tsx` under the lucide
  names they replace (`AlertCircle`, `Users`, `Wallet`...), so a screen imports those names from there, never from
  `lucide-react`; a test fails if a screen goes back to the outline. Each keeps the lucide class of the outline, so
  the job colours still apply. A solid drawing for another concept is added the same way. UI-ICONS-10 (owner,
  22 Dec, "استمر") drew 22 more (archive, calendar with clock, add date, camera, add picture, QR code, chart, shield
  alert, grid, message, tags, printer, lock, clock, document, store, phone, key, sparkles, lightning, ID card, play)
  and gave the warning triangle, bell, checked person and list clipboard their lucide names too. UI-ICONS-11
  (owner, 22 Dec, "استمر") drew 27 more (send, block, restore, library, folder tree, scroll, palette, verified
  badge, date range, remove person, add staff, dumbbell, upload file, new file, plug, heart pulse, pause, cart, crown,
  call, calculator, briefcase, settings gear, hourglass, service bell, add, shapes) and gave the star its lucide
  name. UI-ICONS-13 (owner, 22 Dec, "استمر بنفس النهج الان و مستقبلا") drew the last 50 (snowflake, ticket,
  moon, coin, flower, discount badge, box, layers, map pin, barcode, crates, chat bubbles, award, heart, inbox,
  light bulb, smile, thumbs up, trend, ringing bell, timers, offline marks, globe, keyboard, scanner, handshake,
  activity, broken link, text, wand, question, cancel, no entry, and the actions edit, delete, save, search,
  download, upload, copy, view, sign in, sign out, pause, play and eraser) and gave clock, pause circle, keyhole
  lock and settings their lucide names. The action icons take job colours too (owner, same day, "Colour them"):
  save in success green; search, view, download, upload and sign in in info blue; edit, copy, text, keyboard and
  eraser in the records colour; night in the time colour.
- Only stroke controls stay lucide outlines: the loading spinner, add, remove, close, tick, arrows and chevrons,
  menu and drag handles, pins, side panels, refresh, undo, repeat and sliders. The test
  `frontend/src/shared/ui/iconBatch13.test.tsx` keeps it that way for future screens: any other icon imported
  from `lucide-react` fails it until it gets a solid drawing in `solidGlyphs.tsx`, with its colour by the rules
  below.
- Colour strength (UI-ICONS-10, owner, 22 Dec, "زد حدة اللون قليلاً"): the job colours in the table above carry
  about 15% more colour than before at the same lightness, so their contrast on white is unchanged. The gradient
  tiles start from a less washed light end (80% of the tile colour instead of 68%), and `--icon-vivid` (1.2 in
  `appIcon.css`) lifts the colour of every gradient tile and white tile from its own colour, so a club's section
  colours and future sections are lifted the same way. Browsers without relative colours keep the plain colours.
- Equal strength (UI-ICONS-12, owner, 22 Dec, "يجب ان تكون حدة الالوان متساوية"): every icon colour, section
  tiles and job colours alike, has the same OKLCH lightness (0.58) and the same colour strength (chroma 0.14).
  Teal and cyan hues cannot reach that strength at this lightness on screens, so they sit at the strongest they
  can. The calm slate colours of the system pages (settings, audit, roles, policies, branches, security) keep their
  low colour and only take the same lightness. `--icon-l: 0.58` holds a club's own colours at the same lightness
  too. Every tile has a white drawing now (the amber notifications tile no longer needs dark ink), and every colour
  keeps at least 4:1 contrast on white. A new colour follows the same rule: its own hue, lightness 0.58, and
  chroma 0.14 or the most that hue allows. The gradient of a tile (owner, same day, "رفع حيوية التدرج فيها قليلاً جداً")
  starts from the tile's own colour, 0.05 lighter and 8% stronger, instead of the colour washed with white, so
  every tile is equally, and only a little, livelier. Browsers without relative colours mix 84% colour.
- Settings > brand and identity has a second switch under the colour switch: "مربعات بيضاء للأيقونات الثانوية"
  (white tiles for secondary icons). It is kept per person on the device, on by default; turned off, secondary icons
  stay plain drawings in their job colour.

## Accessibility

Decorative icons stay `aria-hidden`; an icon that is the only content of a control gets an `aria-label` on the
control. Higher-contrast and forced-colours settings on the device turn the tiles flat and solid or hand colours to
the system.

## UI-ICONS-03

The tile look, the solid reference drawings, IconFrame and the club colours are in `UI-ICONS-03-icon-system.md`.
