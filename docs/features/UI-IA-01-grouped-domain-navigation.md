# UI-IA-01 — Grouped Domain Navigation

**Status:** Implemented on isolated branch; RTL/LTR mobile navigation verified; full CI passed (28/28).  
**Target:** React staff console at `/admin/`.  
**Baseline:** `main` after PR #119 (2026-12-09).

## Goal

Replace the flat workspace list with a collapsible, permission-filtered navigation tree grouped by the employee's business domain, without changing existing feature ownership, API contracts, permissions or screen behavior.

## Current groups

| Group | Current destinations | Visibility rule |
|---|---|---|
| Overview | Overview | Always available after authentication |
| Club management | Members, Leads, Import members | `member.read`, `lead.manage`, `import.run` independently |
| Daily operations | Reception & attendance | `checkin.record` for recording; `checkin.history.read` for history |
| Finance | Cash & payments, Invoices | `cash.session` or `payment.collect`; `invoice.read` independently |
| Reports & analytics | Reports | `report.view` |
| System & governance | Audit log, Administration, Membership policies | `audit.read`; any of `branch.manage`, `plan.manage`, `staff.manage` for Administration; `membership.policy.manage` for Membership policies (OWNER-only) |

Only destinations with an implemented current workflow are rendered. Membership policies is a real OWNER-only registry workspace on the MEM-PKG-04 feature branch; its API remains the authorization boundary. Classes, training, retail, HR, notification center, AI and global search are not added as empty menu items.

## Interaction and accessibility

- Each group has an explicit expand/collapse button with `aria-expanded` and `aria-controls`.
- All groups start expanded to preserve discoverability for existing users.
- Group controls and destination buttons are keyboard reachable and retain visible focus styling.
- Active destination retains `aria-current="page"` and the existing active navigation styling.
- Mobile/tablet drawer behavior and current locale direction remain owned by the existing shell; drawer open/close is verified in RTL and LTR at 390×844, and tablet drawer dismissal is verified at 820×900. On desktop, the sidebar can collapse to an icon rail and expand again; its state is persisted locally and the content offset follows the selected width. Staff and permissions administration remains usable in either state.
- Group visibility is derived from the same authenticated permission context as before; the backend remains the authorization boundary.

## Non-goals

- No new route model, deep links, breadcrumbs or browser history behavior; these belong to UI-IA-02.
- No new backend endpoint, permission, role or database model.
- No changes to feature pages, API requests, financial logic or branch-scope enforcement.
- No fabricated destinations for planned domains.

## Acceptance

- [x] Existing workspaces are grouped without removing or renaming their actions.
- [x] Empty groups are hidden for roles with no permitted destinations.
- [x] Group collapse/expand exposes `aria-expanded` and `aria-controls`.
- [x] Workspace links remain independently permission-filtered.
- [x] Membership Policies is rendered only for `membership.policy.manage`; frontend component tests verify unauthorized users do not trigger policy API reads.
- [x] Browser tests cover collapse/expand, destination visibility, active-group auto-expansion and empty-group hiding for KIOSK.
- [x] Full CI passed on the PR head (28/28 steps; no failed steps).
- [x] RTL/LTR locale switching and mobile drawer open/close behavior verified in Playwright.
- [x] Desktop persistent sidebar group expand/collapse and tablet (820×900) drawer open/close via backdrop and close button verified in Playwright.
- [x] Desktop sidebar collapse/expand and staff/permissions administration usability covered by Playwright.
