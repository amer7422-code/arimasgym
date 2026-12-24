# APPLE-08 — phone bar, page icons, steps, and the rule for new screens

Status: in a draft pull request (24 Dec 2026), waiting for its tests and the owner's yes to merge. No database change, no new permission, no new package.

Owner, 24 Dec 2026: "ضيف كل من اشكال و رموز و ارشادات و ايقونات ابل", then "اجعل كل الشاشات المستقبلية تضاف اليها اشكال و رموز
و ارشادات و ايقونات ابل تلقائيا".

## What changed

1. **Page bar on a phone** (`PhoneTabBar.tsx`): a floating glass bar with up to four pages and "More", which opens the
   menu. It shows only pages the role opens. Under 768 px only.
2. **Red counts** (`sectionAlerts.ts`): unread alerts on the icon of the page where they are dealt with, in the menu and
   on the bar. They come from the bell's own cards, so nothing more is asked of the server. The bell's count is red too.
3. **Section icon before every page title** (`PageIcon.tsx`, 36 pages).
4. **Subscription settings list**: each section has its icon and a chevron, as in Apple's Settings.
5. **Steps** (`Steps.tsx`): the member import shows its three steps. Adding a member ticks the step that is done.
6. **A place to drop a file** (`FileDrop.tsx`) on the import page. A file that is not CSV is refused with a clear message.
7. **From the stylesheet alone** (`appleParts.css`): the pop-up arrows of every list, a calendar and a clock in date and
   hour fields, round ticks for choosing several, and Apple's petals as the waiting mark.
8. **Less and more buttons** on the four numbers of "Start and first attendance", the category order and WhatsApp's daily
   limit.
9. **The rule for new screens**: `APPLE-DESIGN-FOR-NEW-SCREENS.md`, `AGENTS.md` section 12 and `appleScreens.test.ts`.

## Settings

Settings > Brand and identity > "Phone and alert counts", for each person on each device:

- page bar on the phone, on or off, and its four pages in the person's own order
- alert counts on icons, on or off

The existing switch "State symbols and name circles" also hides page icons and brings back the plain waiting mark.

## Left out on purpose

- Row buttons were not moved behind a three-dot menu: they would take one more tap.
- Apple's SF Symbols: their licence allows them only in apps for Apple's systems. The drawings are ours.

## Checks

- `PhoneTabBar.test.tsx`, `Steps.test.tsx`, `appleScreens.test.ts`.
- Not run locally (AGENTS.md section 7). Not yet looked at in a real browser.
