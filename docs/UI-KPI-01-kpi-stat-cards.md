# UI-KPI-01: KPI stat cards

Status: component only, on branch `claude/kpi-stat-cards`. No screen uses it yet; no API, migration or permission change.

## What it is

`frontend/src/shared/ui/KpiStatCards.tsx` renders a row of KPI cards from a list of items (data, not JSX):

- Grid: 1 column on phones, 2 from 640px, 3 from 1024px, 16px gap. `dir="rtl"` by default.
- Card: white, 16px radius, `1px solid #F1F5F9`, shadow `0 2px 8px rgba(15,23,42,.04)`, 20px padding, icon tile first
  (right side in RTL), value (28px, 32px on desktop, 700, `#0F172A`) and label (14px, `#64748B`) on the left.
- Icon tile: 52x52, 14px radius, top-to-bottom gradient.
- Liquid glass colour style: the card becomes frosted glass; solid white when the device asks for reduced transparency.

## Safe configuration

- `iconKey` must be a key of the `KPI_ICONS` allowlist (typed `KpiIconKey`); an unknown key shows `barChart`.
- `tone` must be a key of `KPI_TONES` (indigo, amber, coral, sky, orange, emerald, slate); unknown shows slate.
- Optional `gradient` / `iconColor` are accepted only as plain hex colours, so saved club settings can never carry
  raw SVG or other CSS.
- `visible: false` hides a card; a screen wires this to its own Settings switch (owner rule: every element can be
  switched on/off from Settings).

## Feedback preset

`feedbackKpiItems(values)` builds the six owner-specified cards (total, unread, complaints, suggestions, ratings,
average rating with a 5-star row). The app has no member feedback/ratings data yet, so a screen must supply the numbers.
