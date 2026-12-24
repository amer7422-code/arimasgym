# APPLE-04: more symbols and shapes

**Status:** live since 2026-12-24 (#324); CI passed. Not yet looked at in a real browser.

The owner asked on 2026-12-24: "ضف مزيد من الرموز او الاشكال او الإرشادات ابل". This builds on
[APPLE-03](APPLE-03-dark-mode-and-remaining-guidance.md). No database change, no new permission, no new package.

## Apple's guidance and what changed

| Apple's guidance (Human Interface Guidelines) | In the system |
| --- | --- |
| Color, Accessibility: never say a state by colour alone | Every `StatusBadge` shows the drawing of its state: active, frozen, expired, waiting, absent and so on. One table, `shared/ui/statusSymbols.ts`, so a state has the same drawing on every screen |
| Activity rings, Gauges, Progress indicators: a ring for a part of a whole, with the number beside it | `ProgressRing`: days left on a running subscription, and how much of the instalments is paid |
| Contacts: a circle with the person's first letter where there is no photo | `Monogram`: the members list, and staff without a photo. Staff photos are circles too |
| Icons: one drawing for one idea; Writing: one word for one thing | Payment methods carry a drawing and one name everywhere. The cash page and the invoices showed the code (CASH, BANK_TRANSFER) instead of a word |
| Empty states: a large symbol, why it is empty, the next step | Every `EmptyState` has a drawing on two soft circles. Each screen gives its own |

The drawings are the app's own solid ones (`solidGlyphs.tsx`). Apple's SF Symbols are not used: their licence keeps them to apps
that run on Apple's systems.

## Turning them off

Settings, Branding and identity: "رموز الحالات ودوائر الأسماء", for this person on this device, on by default. The words always
stay. Rings stay too, because they carry a number.

## For a new screen

- `StatusBadge`: pass `status` with the state's code and the tone from `statusTone`. Pass `icon={null}` for a label that is not a
  state. Add a new state to `STATUS_SYMBOLS` once.
- `PaymentMethodMark` for a payment method, never the code itself.
- `ProgressRing` only for a real part of a whole, with the whole fact in `label`.
- `EmptyState`: give it the drawing of what is missing.

## Tests

`frontend/src/shared/ui/Shapes.test.tsx`; the dark colours of the ring are covered by the rules of `appleDark.test.ts`.
