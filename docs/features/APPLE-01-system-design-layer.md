# APPLE-01: Apple's design guidance across the system

**Status:** live since 2026-12-24 (#321); CI passed. Not yet looked at in a real browser.

The owner asked on 2026-12-24: "لا فقط من الان و صاعدا عتمد علي تصميم ابل الاخير", then "واجع اشادات ابل و طبقها في سائر النظام".

## What it is

One stylesheet, `frontend/src/shared/ui/appleDesign.css`, loaded last. It restyles the shared classes that every screen already
uses, so all screens follow at once and a new screen follows with no extra work. It belongs to the liquid glass colour style, which
is the default. The functional, club and current styles stay exactly as they were, as choices in Settings. No screen lost or gained
a button, a field or a permission. No database change and no new package.

## Apple's guidance and where it is applied

| Apple's guidance (Human Interface Guidelines) | In the system |
| --- | --- |
| Glass is for navigation and controls; content stays solid | Top bar and sidebar are glass; cards, tables and forms are solid white |
| Sidebars float in glass above the page | The sidebar floats 8px off the edge with round corners. Its default colour in this style is clear glass; a colour someone already chose stays |
| One accent colour marks the main action, one or two in a view | `.primary-button` is the only filled button; everything else is a grey capsule with blue words (`.secondary-button` had no style before) |
| Red only for actions that destroy | Delete buttons and overdue money |
| The chosen one of several is not a main action | Choices show a blue tint, not a filled button |
| Touch targets of 44 points | Buttons, icon buttons and switches; compact table buttons grow on touch screens only |
| Hairline edges instead of shadows, concentric corners | Cards, sheets and drawers |
| Alternate rows in wide tables | Every table; a phone keeps one card per row |
| 11 points or more, bold and not heavier | Type weights and the smallest labels; Apple's system font on Apple devices |
| Reduce transparency, increase contrast, reduce motion | Media queries at the end of the file |

## Colours

Section and icon colours use Apple's system colours in their higher-contrast values, so all have about one strength (owner, 22 Dec:
"يجب ان تكون حدة الالوان متساوية"). White words on filled surfaces keep at least 4.5:1; drawings keep at least 3:1.

## Tests

- `frontend/src/shared/ui/appleDesign.test.ts`: every rule stays inside the liquid glass style, load order, contrast, device settings.
- `frontend/src/shared/sidebarPreference.test.ts`: the default sidebar colour per style.
- `test/ui/admin-v2.spec.cjs`: floating sidebar, the tint of the current page, and the dark, navy and light choices.
