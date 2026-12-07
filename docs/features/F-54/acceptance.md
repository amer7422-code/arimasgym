# F-54 — Rooms, zones and resources: acceptance

**Tier:** M · **PR:** #88 (stacked on #87) · **Spec:** [spec.md](spec.md)

## 06 Test report (local, scratch PostgreSQL 16 + Playwright; CI runs on push)
| Suite | Result | New tests | Covers |
|---|---|---|---|
| Unit | 86/86 | 3 (`branch-resources.spec.ts`) | name normalisation, type, capacity 1–500, equipment without capacity, notes ≤ 500 |
| E2E | 105/105 | 6 (`branch-resources.e2e-spec.ts`) | AC-1 audit of create/edit/deactivate/reactivate (repeat not double-audited); AC-2 duplicate names; validation; AC-3 manager/reception 403, other-branch read 403, foreign id 404; AC-4 inactive hidden; DB CHECK rejects bypassing rows |
| Regression (AC-5) | full suite green | — | no existing test changed |
| API contract | `api:verify` 74 operations | — | 5 new routes |
| UI (AC-6) | 19/19 | 1 | add, duplicate-name message, edit, deactivate |
| Security | covered in E2E | — | `branch.manage` + `assertBranch`; lookups by (branch, id) |

## 07 Review verdict
Pending: reviewer agent or owner (not the implementer).

## 08 Release (G7 — owner)
- Owner approval: **pending**
- Plan: Neon backup branch → rehearsal of `20261207170000_branch_resources` on a production copy → merge #87 then #88 → Render deploy → live smoke.
- Activation: inert until resources are added.
- Rollback: revert the PR; the table and enum are additive and unused by other code.

## 09 Operations (G8)
After release: health/readiness, migration finished, `GET /branches/:id/resources` → 401 without token, console contains the «الموارد» section. Errors/logs partial until OPS-OBS-001.

## 10 Closure (G9)
☑ Feature Catalog ☑ API Contract Catalog ☑ Database Relationship Map ☑ Domain Relationship Map ☑ RBAC Matrix ☑ System Integration Matrix ☑ End-to-End Workflows ☑ Event Catalog ☑ Execution Backlog ☐ CHANGELOG (at release)

## Gate summary
| G0 | G1 | G2 | G3 | G4 | G5 | G6 | G7 | G8 | G9 |
|---|---|---|---|---|---|---|---|---|---|
| ✓ owner | ✓ | ✓ | owner said proceed; reviewer pending | ✓ | ✓ local | ✓ local | ☐ owner | — | ✓ except CHANGELOG |
