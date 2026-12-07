# <FEATURE-ID> — <name>: acceptance

## 06 Test report (G5, G6)
| Suite | Result | Evidence (CI run / local) | New tests |
|---|---|---|---|
| Unit | | | |
| Integration / E2E | | | |
| Regression (full suite) | | | |
| API contract (`api:verify`) | | | |
| Security: permissions, negative cross-branch | | | |
| Financial: journals balance, currency | | | |
| UI (Playwright) | | | |
| Failure / retry / idempotency | | | |
| Performance (if relevant) | | | |

## 07 Review verdict (reviewer, not the implementer)
Checklist: spec followed · no out-of-scope files · permissions · migration safety · old data · API · regression · docs · rollback.
**Verdict:** APPROVED / CONDITIONAL (conditions: …) / REJECTED — by <reviewer> on <date>

## 08 Release (G7 — owner)
- Owner approval: <date, where>
- Backup branch: · Migration rehearsal: · Merge PR/SHA: · Deploy id:
- Activation: inert until configured / flag / branches:
- Rollback plan:

## 09 Operations (G8)
| Check | Result | When |
|---|---|---|
| Health / readiness | | |
| Migration finished | | |
| Errors / logs | | |
| Data / financial checks | | |
| User feedback | | |

## 10 Closure (G9)
☐ Feature Catalog ☐ API Contract Catalog ☐ Database Relationship Map ☐ Domain Relationship Map ☐ RBAC Matrix ☐ System Integration Matrix ☐ End-to-End Workflows ☐ Event Catalog ☐ Execution Backlog ☐ CHANGELOG

## Gate summary
| G0 | G1 | G2 | G3 | G4 | G5 | G6 | G7 | G8 | G9 |
|---|---|---|---|---|---|---|---|---|---|
| | | | | | | | | | |
