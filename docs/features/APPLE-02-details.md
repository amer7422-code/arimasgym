# APPLE-02: the smaller points of Apple's guidance

**Status:** verification pending (built on a local branch; no check has run yet).

The owner asked on 2026-12-24: "راجع مزيد من اشادات ابل و طبقها في سائر النظام لكل التفاصيل". This builds on
[APPLE-01](APPLE-01-system-design-layer.md). No database change, no new permission, no new package, and no button or field removed.

## Apple's guidance and what changed

| Apple's guidance (Human Interface Guidelines) | In the system |
| --- | --- |
| Right to left: back points right in Arabic, forward points left | One set of icons, `shared/ui/DirectionIcons.tsx`. The members list and the attendance calendar pointed the wrong way in Arabic; cash, invoices and "back to staff" pointed the wrong way in English |
| Alerts: the title says the situation, the button names the step, Cancel stays Cancel | Every question before a step has its own title and its own button word (حذف, أرشفة, فك التخصيص). A question about cancelling a leave offers "إبقاء الإجازة", so no two buttons say "إلغاء" |
| Alerts: a phone shows two buttons of equal width | The question window on a phone |
| Use the app's own windows | Rejecting an attendance correction and copying a role asked in the browser's grey box; both now ask in the app's window (`askText`) |
| Search fields: a clear button, and a Search key on the keyboard | Members, subscriptions and point of sale got the clear button; every search box shows the Search key |
| Segmented controls: two to five views of one thing | `Tabs`, and `.view-switch` around small switches |
| Text fields: say what the field holds, so the keyboard and saved passwords can help | Sign-in, new-password and temporary-password fields; no capital letters or corrections in the user name |
| Typography: text follows the size chosen on the device | `shared/ui/deviceDetails.ts` grows the whole interface with the iPhone's text size, up to 130% |
| Typography: Arabic is never letter-spaced; nothing is lost when text is cut | No spacing on Arabic headings; a cut name shows in full under the pointer |
| Layout: show that content goes on | A table wider than the screen fades at the side that has more |
| Scroll views: a bar's edge appears when content passes under it | The top bar |
| Feedback: every press answers; an empty screen offers the next step | Buttons shrink slightly under the finger; empty lists offer "show all" or "add the first one" |
| Motion: reduced motion keeps meaning | A waiting mark fades in place; before, it stood still and looked stuck |
| Accessibility: not by colour alone, 44-point targets | On and off marks on switches when the device asks for more contrast; larger close button on messages |

## For a new screen

- Use `BackChevron`, `ForwardChevron`, `BackArrow` and `ForwardArrow`; a test fails any left or right arrow that ignores the language.
- Call `askConfirm({ title, message, tone, confirmLabel })` with a verb on the button, and `askText` for one line of text.
- Put `SearchField`, or `ClearSearchButton` inside a `relative` box, on every search.
- Give `EmptyState` an `action` when there is a next step.

## Where the style applies

`frontend/src/shared/ui/appleDetails.css` works in the liquid glass style only, as in APPLE-01. The arrows, the questions, the clear
buttons, the empty lists and the text size work in every style, because they are about use and not about look.

## Not done

Dark mode, which Apple's guidance also asks for, changes every screen and is the owner's decision.

## Tests

`appleDetails.test.ts`, `deviceDetails.test.ts`, `DirectionIcons.test.tsx` and new cases in `UiKit.test.tsx` (all in
`frontend/src/shared/ui`); `test/ui/admin-v2.spec.cjs` presses the new button words.
