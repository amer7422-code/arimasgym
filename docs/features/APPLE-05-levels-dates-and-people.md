# APPLE-05: levels, dates and people

**Status:** live since 2026-12-24 (#325); CI passed. Not yet looked at in a real browser.

The owner asked on 2026-12-24: "ضف مزيد من رموز و ارشادات و اشكال ابل". Every page of the Human Interface Guidelines was
already read for [APPLE-03](APPLE-03-dark-mode-and-remaining-guidance.md), so this round looks for places where the system did not
follow them yet. It builds on [APPLE-04](APPLE-04-symbols-and-shapes.md). No database change, no new permission, no new package,
and no button or field removed.

## Apple's guidance and what changed

| Apple's guidance (Human Interface Guidelines) | In the system |
| --- | --- |
| Gauges: show a level inside its range beside the number | `LevelBar`: leave left (leave page and "my attendance"), services left in a package, how full the suggested trainer is, WhatsApp messages sent of the daily limit. It turns orange near the end and red at the end |
| Lists and tables: a small picture helps a person find a row | `DateTile`, the month over the day: expiring subscriptions, follow-ups, leave requests. The full date stays beside it |
| Contacts: a circle with the first letter where there is no photo | Attendance, leave, payroll, shift planner, attendance corrections, employee file, trainer workspace, follow-ups, leads, the entry result at reception, and a member's file with no photo |
| Empty states: a large symbol, why it is empty, the next step | About 20 lists still showed a plain grey line: members, packages, follow-ups, expiring, staff, teams, branches, leave, attendance, payroll, shifts, contracts, trainer workspace, the empty cart |
| Color: never say a state by colour alone | Follow-ups say open, done, cancelled and overdue with the shared badge, and each way of contact has its drawing. The member's state in the file, and "renewed", use the same badge |
| Buttons, Segmented controls: a filled button is for the main action, not for choosing a view | The trainer's "all / ending soon" is a segmented control |
| Color: one colour, one meaning | The approvals center has a section colour of its own |

A person keeps one colour: staff circles take it from the name, because different pages know the same person by different numbers.

## Turning them off

The switch from APPLE-04 (Settings, "رموز الحالات ودوائر الأسماء") also covers the date tiles and the level bars. The words and numbers
always stay.

## For a new screen

- `LevelBar kind="left"` for what remains of an allowance, `kind="used"` for how full something is. The numbers stay in words beside it.
- `DateTile` beside a date that people look for in a list, never in place of the full date.
- `EmployeeFileLink` already carries the circle. Elsewhere put `Monogram` and the name inside `.person-name`.
- `ContactChannelMark` for a way of contact.

## Looked at, and left as it is

- Tables inside reports keep a short line when empty, because a large drawing would hide the headings.
- Stock has no level bar: the system knows the quantity and the low limit, but not a full level to compare with.

## Tests

`frontend/src/shared/ui/Shapes.test.tsx`.
