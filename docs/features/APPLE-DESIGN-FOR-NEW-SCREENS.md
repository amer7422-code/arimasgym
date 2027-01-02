# Apple's design on every new screen

Owner, 24 Dec 2026: "اجعل كل الشاشات المستقبلية تضاف اليها اشكال و رموز و ارشادات و ايقونات ابل تلقائيا" (make every future
screen get Apple's shapes, symbols, guidance and icons automatically).

This page is the short list. The reasons are in `APPLE-01` to `APPLE-08`.

## What a screen gets by itself

Plain HTML inside the app is styled for light, dark, more contrast, less motion and both directions. Write nothing for:

- buttons with the classes `primary-button`, `secondary-button`, `danger-button` and `icon-button`
- fields with the class `form-control`, and any `<select>`: Apple's two small arrows
- date and hour fields: a calendar or a clock
- `<input type="checkbox" role="switch">`: a switch. Without `role="switch"`: a round tick for choosing several
- a waiting mark, from `LoaderCircle` with `animate-spin`: Apple's eight petals
- success, error and warning boxes: a drawing before the words
- icons: each takes the colour of its job from its name
- tables, cards, windows, tabs and headings

## What a screen asks for

| The screen has | Use | Where |
| --- | --- | --- |
| a page title | `<PageHeader icon="…">`, or `<PageIcon name="…" />` first inside `<h1>` | `shared/ui/Primitives.tsx`, `PageIcon.tsx` |
| a new section | an entry in the registry, with its drawing and a colour of its own | `shared/ui/AppIcon.tsx` |
| any drawing | the solid drawings, never a new icon package or Apple's SF Symbols (their licence allows them only in apps for Apple's systems) | `shared/ui/solidGlyphs.tsx` |
| a whole number | `<Stepper><input type="number" … /></Stepper>` | `shared/ui/Stepper.tsx` |
| an hour of the day | `HourSelect` | `shared/ui/HourSelect.tsx` |
| something to turn on or off | `SettingToggleRow` | `shared/ui/SettingToggleRow.tsx` |
| a state | `StatusBadge` with `status` | `shared/ui/StatusBadge.tsx` |
| money | `formatCurrency`, or `formatAmount` with no currency: always 10,000.00 | `shared/formatters.ts` |
| a person | `Monogram` | `shared/ui/Shapes.tsx` |
| a date that matters | `DateTile` | `shared/ui/Shapes.tsx` |
| how much is left or paid | `ProgressRing` for one, `LevelBar` in a list | `shared/ui/Shapes.tsx` |
| numbers over time, or parts of a whole | `BarSeries`, `PartsBar` | `shared/ui/Charts.tsx` |
| work in several steps | `Steps` | `shared/ui/Steps.tsx` |
| a file to choose | `FileDrop` around the button | `shared/ui/FileDrop.tsx` |
| an empty list | `EmptyState` with an icon and the next step | `shared/ui/Primitives.tsx` |
| a question before an action | `askConfirm` with a verb, `askText` | `shared/ui/ConfirmDialog.tsx` |
| back and forward | `BackChevron`, `ForwardChevron` | `shared/ui/DirectionIcons.tsx` |
| a search | `SearchField` | `shared/ui/SearchField.tsx` |
| a new alert | its page in `ALERT_SECTIONS`, so the red count finds it | `shared/sectionAlerts.ts` |

`Modal` takes the person to the first box that needs correcting when a save is refused, as long as the box carries its
`error` (`aria-invalid`). In a `FilterBar` the first filter takes the free room unless it is a date.

## What stops a screen without them

- `shared/ui/appleScreens.test.ts`: a page with no title or section icon, a whole number with no buttons, a setting that
  is a tick box, the browser's own question window, or an amount written straight from the server beside its currency. The
  message names the part to use.
- `shared/ui/iconBatch13.test.tsx`: a drawing from outside the registry.
- `shared/activityWords.test.ts`: a history that would show a code in place of words.
- The type check: `PageHeader` without `icon`, a subscription settings section without a drawing, or an alert without a page.

Taste is not tested: whether a chart or a ring fits a screen is still for the person who builds it. Show the owner a
picture in light and dark before a push.
