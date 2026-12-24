# APPLE-07: controls and messages

**Status:** live since 2026-12-24 (PR 326); CI passed. Not yet looked at in a real browser.

The owner asked on 2026-12-24: "ادمج وضيف المزيد من اشكال و رموز و ارشادات ابل". This builds on
[APPLE-06](APPLE-06-charts-and-history.md). No database change, no new permission, no new package, and no button or field removed.

## Apple's guidance and what changed

| Apple's guidance (Human Interface Guidelines) | In the system |
| --- | --- |
| Steppers: two buttons, less and more, beside a small number that a person changes a little at a time | `Stepper` around about 55 fields: days, counts, minutes and years in packages, freezing, renewal, transfer, instalments, shifts, leave, services, alerts, attendance and WhatsApp |
| Toggles: a switch for turning one thing on or off, a tick box for choosing items from a list | About 40 on/off choices that were small tick boxes are switches now, at the end of their row. Picking people, packages, types or permissions stays a tick box, and so does the box that confirms a refund |
| Pickers: offer the values in words the person knows | The hours of automatic messages and quiet time are picked as "9:00 ص", not typed as 0 to 23 |
| Color, Feedback: never colour alone; say what kind of message it is | Every short message in a screen or window that had only its colour carries a drawing: done, careful, or failed |
| Disclosure controls: one arrow that points along the words and turns down when open | The parts that open and close |

## Turning them off

The switch from APPLE-04 (Settings, "رموز الحالات ودوائر الأسماء") also covers the two stepper buttons and the drawings on messages. The
fields and the words always stay.

## For a new screen

- Put `<Stepper>` around `<input type="number">` when the number is small and whole: `<Stepper><input … /></Stepper>`. Not for money,
  a percentage with a fraction, a phone number or a cell in a dense table.
- An on/off choice is `SettingToggleRow`, or an input with `role="switch"`. A tick box is for choosing items from a list.
- `HourSelect` for an hour of the day.
- A message with `role="alert"` or `role="status"` and a palette colour gets its drawing by itself.

## Tests

`frontend/src/shared/ui/Stepper.test.tsx`.
