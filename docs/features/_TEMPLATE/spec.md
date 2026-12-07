# <FEATURE-ID> — <name>: specification

**Tier:** S / M / L · **Backlog:** <task ids> · **Owner of the work:** <implementer> · **Reviewer:** <reviewer>

## 00 Brief (G0 — owner)
- Problem:
- Users who benefit:
- Operational goal and value:
- In scope:
- Out of scope:
- Success measure (how we will know it works):
- G0: ☐ approved by owner on <date> (<where: chat/PR comment>)

## 01 Current state (G1)
| Area | What exists (file/route/table) | Missing | Must not change |
|---|---|---|---|
| Backend | | | |
| Frontend | | | |
| Database | | | |
| API | | | |
| RBAC / branch scope | | | |
| Finance | | | |
| Events / jobs | | | |
| Tests | | | |
| Docs / decisions | | | |
Existing function to extend instead of duplicating:
Files expected to change:

## 02 Impact (G2)
Reads: · Creates/changes: · Affected modules and effect:
| Scenario | Effect |
|---|---|
| A step fails half-way | |
| The request is repeated | |
| Member moved to another branch | |
| External service / network down | |

## 03 Requirements
| Case | Required behaviour |
|---|---|
| | |
Validation · States · Permissions · Messages/errors · Edge cases · Delete/restore
**Acceptance criteria** (testable, numbered AC-1…):

## 04 Design (G3)
| Layer | Change |
|---|---|
| Database / migration (expand-only?) | |
| Domain rules | |
| Application services | |
| API (routes, DTOs, responses, status codes) | |
| Authorization / branch scope | |
| Audit events | |
| Idempotency / transactions | |
| Frontend | |
| Events / jobs | |
Dependencies added (with the licence and dependency gate):
Rollback approach:
- G3: ☐ reviewer · ☐ owner (required for money, law, privacy, member-facing policy)

## 05 Plan
| Task | Work | Files | Depends on | Tests | Done when |
|---|---|---|---|---|---|
