# APPLE-06: charts and history

**Status:** live since 2026-12-24 (PR 326); CI passed. Not yet looked at in a real browser.

The owner asked on 2026-12-24: "ارفع وضف المزيد". Apple's pages on charts and on writing were read again and held against the
reports and the history screens. It builds on [APPLE-05](APPLE-05-levels-dates-and-people.md). No database change, no new
permission, no new package, and no button or field removed.

## Apple's guidance and what changed

| Apple's guidance (Human Interface Guidelines) | In the system |
| --- | --- |
| Charts: bars for sums over time, a scale from zero with familiar numbers, few grid lines | `BarSeries`: attendance trends, and net payroll of each month. Days with no visits are drawn too, so two busy days a week apart no longer stand side by side |
| Charts: say the main point in words first | One line above the chart: the highest day and the average |
| Charts: a finger anywhere on the plot reads the nearest value; the arrow keys work; every value is readable aloud | The whole plot is one control. In Arabic the first day is on the right and the arrows follow |
| Charts: do not require touching to get important numbers | The full list of numbers stays under the chart |
| Charts: bars can show the parts of a whole; the same colours for the same kind of chart | `PartsBar`: attendance by gender, bookings by state, staff by kind of work, money collected by payment method |
| Gauges, Charts: compare one row with another | A thin bar beside the number: branches, services, specialists, sellers, revenue beside expenses |
| Color: never by colour alone | A change since another period has an arrow, a word for a screen reader and a colour. More refusals is red, more visits is green |
| Writing: plain words, no codes | The audit log, a member's activity and an employee's change log say what happened in words. All of them showed codes such as `INVOICE_ISSUED` before, or for some steps. The audit log keeps the code in small letters under the words, for support |
| Lists: a small drawing at the start of a row | Each step in those logs carries the drawing and colour of its section, and a line joins the steps of a member |
| Right to left | The arrow between two packages in a member's history pointed the wrong way in English; table headings of the attendance analytics stood on the wrong side in Arabic |
| Segmented controls, Loading | The staff reports are chosen with a segmented control; analytics and staff reports show the shape of the page while loading |

Numbers hidden for privacy (fewer than five members) stay hidden in the charts. The average, and the parts by gender, are left out
when any number is hidden, so nobody can work it out.

## Turning them off

The switch from APPLE-04 (Settings, "رموز الحالات ودوائر الأسماء") also covers the charts. The numbers stay in the lists and tables.

## For a new screen

- `BarSeries` for sums over time. Give it every period, the quiet ones too, and a `summary` that says the main point.
- `PartsBar` with a `ChartKey` and the words for each part. Five parts at most.
- `LevelBar kind="compare"` for one row beside the largest one; it never warns.
- `ChangeMark` for up or down since another period. Say with `goodWhenUp` whether more is better.
- A new `audit.record` action needs its words in `shared/activityWords.ts`. A test reads the server's files and fails when one is
  missing.

## Looked at, and left as it is

- The daily bars of the dashboard stay as in the owner's picture.
- No lines, circles or three dimensions: bars answer every question these reports ask.

## Tests

`frontend/src/shared/ui/Charts.test.tsx`, `frontend/src/shared/activityWords.test.ts` and
`frontend/src/features/attendance/trendPeriods.test.ts`.
