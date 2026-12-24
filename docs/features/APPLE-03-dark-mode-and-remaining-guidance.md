# APPLE-03: dark mode and the rest of Apple's guidance

**Status:** live since 2026-12-24 (#324); CI passed. Not yet looked at in a real browser.

The owner asked on 2026-12-24: "كل اشادات ابل و طبقها في سائر النظام لكل التفاصيل". This builds on
[APPLE-01](APPLE-01-system-design-layer.md) and [APPLE-02](APPLE-02-details.md). No database change, no new permission, no new
package, and no button or field removed. Every page of the Human Interface Guidelines was read against the system for this round.

## Apple's guidance and what changed

| Apple's guidance (Human Interface Guidelines) | In the system |
| --- | --- |
| Dark Mode, Color: follow the device; three surfaces, each lighter the closer it is; colours made for the dark and not inverted; at least 4.5:1 for small words | `shared/ui/appleDark.css`. Settings and the staff menu offer تلقائي (default, follows the device), فاتح and داكن, kept on that device |
| Windows, Sheets: warn before closing takes unsaved work with it | `Modal`, `Drawer` and the invite window ask "إغلاق دون حفظ؟" when something was typed and not saved |
| Windows: a useful title | The browser tab says the open page, then the club's name |
| Offering help: say what a control does | A button that shows only a drawing says its name under the pointer |
| Virtual keyboards: the keyboard that fits the field | Number fields open the number pad; fields that can go below zero keep the fuller keyboard |
| App icons: one simple mark on a full square, nothing cut by hand | An icon for the home screen and the browser tab, in `frontend/public` |
| Entering data, Dialogs: one keyboard behaviour everywhere | The invite window follows the same focus and Escape rules as the others |

## How dark mode works

- `shared/appearance.ts` puts `data-appearance="light"` or `"dark"` on the page before anything is drawn.
- The screens name their colours through Tailwind's palette, which is a set of variables. The dark file gives the same names dark
  values, so a new screen turns dark with no code of its own.
- It works in the liquid glass style only. Printed receipts and cards stay white.
- An element that must stay light (a sample, a message preview) carries `data-keep-light`.

## For a new screen

- Use palette classes (`text-slate-500`, `bg-rose-50`) or the `--ui-*` and `--ap-*` tokens. A colour written as a number in a new
  stylesheet needs its own dark value.
- A solid coloured surface with white words needs a line under "Coloured surfaces that carry white words".
- `Modal` and `Drawer` ask before closing by themselves. Pass `asksBeforeLosing={false}` only when every row saves itself, and put
  `data-unsaved="ignore"` on a field that only looks something up.
- Give a number field `min={0}` when it cannot be negative, so that the number pad opens.

## Read, and not applied

| Guidance | Why |
| --- | --- |
| Apple Pay, Sign in with Apple, Wallet, Siri, HealthKit, Live Activities, widgets, notifications outside the app | They need a native app or an account with Apple |
| Apple Watch, TV, Vision Pro, CarPlay, Apple Pencil, game controls, Dynamic Island, haptics | The system runs in a browser |
| Launch screens | A skeleton would show the wrong screen to a person who has to sign in. A dark device no longer flashes white |
| Undo and redo | Each step that removes something already asks first, and archived records can be restored |
| Custom keyboard shortcuts | They collide with the browser's own |
| San Francisco font | Apple's licence keeps it to Apple's platforms. Apple devices already show it as the system font |
