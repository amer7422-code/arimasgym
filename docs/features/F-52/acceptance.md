# F-52 — Branch opening hours, holidays and closures: acceptance (retrospective)

**Tier:** M · **PR:** #85 (squash `5bb80be`) · **Released:** 2026-12-07 · Built before the FDL was adopted; this record checks it against the FDL after the fact.

## Brief (reconstructed; **approved by the owner 2026-12-07**)
- **Problem:** branches admit check-ins at any time, including holidays and maintenance days.
- **Users:** owner, branch managers (set hours); reception (sees open/closed; check-in refused when closed).
- **In scope:** weekly hours in branch-local time, several periods a day, whole-day closures, check-in refusal `BRANCH_CLOSED`, admin screen.
- **Out of scope:** extending subscriptions over closures, partial-day closures, a grace period before opening, class booking.
- **Success:** no check-in is allowed outside hours or on a closure day; branches without hours behave as before.

## 06 Test report
| Suite | Result | Evidence |
|---|---|---|
| Unit (incl. 7 schedule tests: time zones incl. UTC+5:30, overnight, closures, validation) | 83/83 | local + CI `build-test` success on PR #85 |
| E2E (incl. 6: permissions, scope, validation, `BRANCH_CLOSED` without using a session, closure add/remove, empty week) | 95/95 alone; 99/99 combined with F-53 | local + CI |
| UI (incl. 1 schedule editor test) | 17/17; 18/18 combined | local Playwright + CI |
| API contract | `api:verify` pass | CI |
| Security: scope 403 on other branch, `branch.manage` for writes | covered in E2E | — |
| Failure / idempotency | Hours replace whole week in one transaction; closures are idempotent by id | E2E |

## 07 Review verdict
**APPROVED** by the owner (not the implementer), 2026-12-07. Owner decisions in chat, 2026-12-07 18:35 (Africa/Cairo): (1) brief approved, (2) rules confirmed, (3) verdict issued. Remaining open item, tracked and not blocking: G8 is partial until OPS-OBS-001 is deployed.

## 08 Release
- Owner instruction to release: chat, 2026-12-07 17:59 ("ارفعه لمشاهدة المميزات").
- Backup branch `backup-before-f52-f53-2026-12-07` (`br-shy-morning-bgjpfhg6`); rehearsal on `rehearsal-f52-f53-2026-12-07` (`br-lingering-fire-bgcxxjt8`) with production data: success.
- Deploy `dep-dcbdg5sipgvc73bgiqq0` live. Activation: **inert until configured** (no branch had hours).
- Rollback: revert PR #85 (code); tables are additive and can stay; enum value `BRANCH_CLOSED` cannot be removed from PostgreSQL but is unused once reverted.

## 09 Operations
| Check | Result |
|---|---|
| `/health`, `/health/ready` | 200 / 200 after deploy |
| Migration `20261207150000_branch_hours_closures` | finished in production `_prisma_migrations` |
| Routes | `GET /branches/:id/schedule` → 401 without token (exists, protected) |
| Errors / logs, user feedback | **partial**: OPS-OBS-001 not deployed; no logged-in use observed yet |

## 10 Closure
☑ Feature Catalog · ☑ RBAC Matrix · ☑ Event Catalog · ☑ API Contract Catalog · ☑ Database Relationship Map · ☑ System Integration Matrix (no external integration; noted) · ☑ End-to-End Workflows (WF-009) · ☑ CHANGELOG · ☐ Domain Relationship Map (no new module; schedule service lives in Organization) · ☐ Execution Backlog task id

## Gate summary
| G0 | G1 | G2 | G3 | G4 | G5 | G6 | G7 | G8 | G9 |
|---|---|---|---|---|---|---|---|---|---|
| ✓ owner | ✓ | ✓ (in PR) | ✓ owner | ✓ | ✓ | ✓ | ✓ owner instruction | partial | ✓ (this PR) |
