# F-53 — Branch list prices for organization-wide plans: acceptance (retrospective)

**Tier:** M (money-adjacent) · **PR:** #86 (squash `0d97762`) · **Released:** 2026-12-07 · Built before the FDL was adopted; checked against it after the fact.

## Brief (reconstructed; **approved by the owner 2026-12-07**)
- **Problem:** an organization-wide plan has one price and one currency, so a branch in another currency cannot sell it and every branch charges the same.
- **Users:** owner (sets prices), reception (sells at the branch price).
- **In scope:** a list price per branch for organization-wide plans, in the branch currency; sale, discount check, invoice and journal use it.
- **Out of scope:** per-branch policy overrides (freeze days, access), price history, scheduled price changes.
- **Success:** a USD branch can sell an SDG plan once priced in USD; without branch prices nothing changes; journals stay balanced per currency.

## 06 Test report
| Suite | Result | Evidence |
|---|---|---|
| Unit | 76/76; 83/83 combined with F-52 | local + CI |
| E2E (incl. 4: currency mismatch, permissions/validation, USD sale with invoice and journal in USD, audit before/after, removal) | 93/93; 99/99 combined | local + CI `build-test` success on `61e87e9` |
| UI (incl. 1: sale offers only branch-priced plans; owner sets a branch price) | 17/17; 18/18 combined | local + CI |
| Financial | Sale journal in branch currency; posting rule unchanged (Dr 1100 / Cr 4000) | E2E |
| Security | `plan.manage` + branch scope for writes; manager 403 | E2E |

## 07 Review verdict
**APPROVED** by the owner (not the implementer), 2026-12-07. Owner decisions in chat, 2026-12-07 18:35 (Africa/Cairo): (1) brief approved, (2) rules confirmed, (3) verdict issued. Pricing rules confirmed: a branch price is in the branch currency, and discounts are checked against the branch list price. Remaining open item, not blocking: G8 partial until OPS-OBS-001.

## 08 Release
- Owner instruction to release: chat, 2026-12-07 17:59.
- Same backup and rehearsal as F-52 (one release). Deploy `dep-dcbdk4rtqb8s73965v50` live, commit `0d97762`.
- Activation: **inert until configured** (no branch prices exist).
- Rollback: revert PR #86; table `plan_branch_prices` is additive. Subscriptions already sold at a branch price keep their own `listPrice`, `price` and currency, so a revert does not change past sales.

## 09 Operations
| Check | Result |
|---|---|
| `/health`, `/health/ready` | 200 / 200 |
| Migration `20261207160000_plan_branch_prices` | finished in production |
| Route `PUT /plans/:id/branch-prices/:branchId` | 401 without token (exists, protected) |
| Errors, financial reconciliation after first real use | **partial**: OPS-OBS-001 not deployed; no branch price set yet |

## 10 Closure
☑ Feature Catalog · ☑ RBAC Matrix · ☑ Event Catalog · ☑ API Contract Catalog · ☑ Database Relationship Map · ☑ End-to-End Workflows (WF-005) · ☑ CHANGELOG · ☐ Execution Backlog task id

## Gate summary
| G0 | G1 | G2 | G3 | G4 | G5 | G6 | G7 | G8 | G9 |
|---|---|---|---|---|---|---|---|---|---|
| ✓ owner | ✓ | ✓ (in PR) | ✓ owner (pricing) | ✓ | ✓ | ✓ | ✓ owner instruction | partial | ✓ (this PR) |
