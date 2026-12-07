# ARIMAS GYM — Feature Development Lifecycle (FDL) v1.0

**Status:** ADOPTED by the owner on 2026-12-07, after review. Mandatory for every new feature and every substantial change to an existing feature.  
**Replaces:** the "Feature intake" steps of FEATURE-TREE-AND-INTAKE (PR #84). That document's licence and dependency rules stay in force as part of stage 1 and stage 6 below.

A feature is not done because its screen works or its API answers. It is done when it has passed every gate below, with evidence.

## 1. Stages and gates

| Stage | Work | Output | Gate | Passed when | Who approves |
|---|---|---|---|---|---|
| 0 Discovery | Problem, users, goal, value, in/out of scope, success measure | `00-brief` | **G0 Scope** | Goal and scope are clear | **Owner** |
| 1 Current state | Read backend, frontend, schema, API, RBAC, finance, events, tests, docs; look for an existing function to extend | `01-current-state` | **G1 Discovery** | Report names what exists, what is missing, what must not be touched, files affected | Reviewer agent |
| 2 Impact | What the feature reads and changes; who is affected; failure, retry, branch transfer, outage | `02-impact` (impact map + dependency matrix) | **G2 Impact** | Every dependent module listed with its effect | Reviewer agent |
| 3 Requirements | Normal and exceptional scenarios, validation, states, permissions, messages, edge cases, delete/restore | `03-requirements` (business rules + acceptance criteria) | **G3 Design** (with stage 4) | Rules and acceptance criteria are testable | **Owner** when money, law, privacy or member-facing policy is involved; otherwise reviewer |
| 4 Design | Layers, services, API contracts, data model, events, audit, idempotency, migration plan | `04-design` | G3 | Design fits the modular monolith and existing contracts | Reviewer agent |
| 5 Plan | Numbered tasks with files, dependencies, inputs/outputs, tests, acceptance | `05-plan` | — | Each task fits in one reviewable change | Implementer |
| 6 Build | In order: schema, domain rules, services, API, permissions/audit, integrations, UI, jobs | Code + migrations | **G4 Implementation** | Only in-scope files changed; no new dependency without the dependency gate | Reviewer agent |
| 7 Test | Unit, integration, API, E2E, regression, security (scope/permissions), financial (journals balance), performance where relevant, UI, failure recovery | `06-test-report` | **G5 Quality** + **G6 Security** | All required suites green in CI; negative cross-branch tests present | CI + reviewer agent |
| 8 Review | Spec conformance, out-of-scope files, permissions, migration safety, old data, API, regression, docs, rollback | `07-acceptance` verdict: APPROVED / CONDITIONAL / REJECTED | G5/G6 | Verdict APPROVED, or CONDITIONAL with the conditions met | Reviewer agent (not the implementer) |
| 9 Release | Backup, migration rehearsal, merge, deploy, rollback plan, gradual activation where possible | `08-release` | **G7 Release** | Owner approval recorded; rollback path written | **Owner** |
| 10 Operate | Errors, logs, latency, DB, duplicates, user reports, financial reconciliation, integration | `09-operations` | **G8 Operations** | Observation window passed with no blocking issue | Implementer, reported to owner |
| 11 Close | Living docs and release notes updated; feature status set | `CHANGELOG.md` + catalog updates | **G9 Closure** | Every document in §5 updated | Reviewer agent |

A failed gate sends the work back to the stage that needs fixing. Nothing moves to production automatically.

## 2. Ten rules that protect the rest of the system

1. No change before reading the code, data and relations it touches.
2. No duplicated function: extend or connect what exists.
3. No change outside the task's scope without updating the spec and its impact.
4. No broken compatibility: keep API contracts, or plan a transition.
5. No unauditable money movement: reversing entries and correct postings only.
6. No trust in client data: branch scope and permissions are decided by the server.
7. No release without regression tests.
8. No risky migration without backup, review, impact and a rollback.
9. No automatic merge or deploy: human approval for both.
10. No claim of completion without evidence: code, tests, run results and documents.

## 3. Size tiers: documents shrink, gates do not

| Tier | Examples | Documents | Gates |
|---|---|---|---|
| **S — small** | Text/label fix, UI tweak with no new data, a bug fix inside one module | Brief, impact and acceptance in the **PR description** | All gates that apply; G7 owner approval still needed for anything that deploys |
| **M — standard** | A feature in one or two modules, additive migration (F-52, F-53) | `docs/features/<ID>/` with **spec.md** (stages 0–5) and **acceptance.md** (stages 7–11) | All |
| **L — major** | Cross-module flows, money/ledger, auth, devices, AI, destructive migrations | Full set (§4) | All, plus a written rollback rehearsal |

Security, test and compatibility gates (G5, G6, the regression suite and the API drift check) are never relaxed for any tier. A feature that touches money, auth, permissions or a migration is at least **M**.

## 4. Feature folder

`docs/features/<FEATURE-ID>/` (inside `docs/`, next to the catalogs it feeds):

```
spec.md          # M: stages 0–5 in one file (sections 00–05 below)
acceptance.md    # M: stages 7–11 in one file, with the gate table and verdict
# L adds, as separate files when sections grow:
00-brief.md  01-current-state.md  02-impact.md  03-requirements.md  04-design.md
05-plan.md   06-test-report.md    07-acceptance.md  08-release.md  09-operations.md
```

Templates: [docs/features/_TEMPLATE/](features/_TEMPLATE/). Each feature folder links its PRs, CI runs, deploy ids and backlog tasks. A document must change when the design changes.

## 5. Definition of Done

A feature is done only when all twelve hold, each with evidence:

1. Need and scope approved (G0).
2. Current system inspected; existing functions identified (G1).
3. Impact and dependencies analysed (G2).
4. Design and business rules approved (G3).
5. Backend, frontend and database implemented as designed (G4).
6. Connected to the related modules.
7. Permissions, branch scope and audit applied.
8. Unit, integration, E2E and regression suites green in CI (G5).
9. Security, failure handling and, where relevant, performance checked (G6).
10. PR reviewed by someone other than the implementer; CI green.
11. Released with owner approval and verified in operation (G7, G8).
12. Living documents and release notes updated (G9): Feature Catalog, API Contract Catalog, Database Relationship Map, Domain Relationship Map, RBAC Matrix, System Integration Matrix, End-to-End Workflows, Event Catalog, Execution Backlog, CHANGELOG.

## 6. Adjustments made during the owner's review (2026-12-07)

The proposed cycle was adopted with these changes, because of the project's current state:

| Topic | Proposal | Adopted rule | Why |
|---|---|---|---|
| Staging | Development → Staging → Production | **Until a staging service exists**, G7 uses a Neon backup branch plus a migration rehearsal on a Neon copy of production data, and a smoke check after deploy. A staging decision is recorded as backlog task OPS-STAGE-001. | There is one Render service and one Neon production branch today. |
| Feature flags | Use flags when needed | Until F-59 (feature switches) exists, a feature must be **inert until configured**: no behaviour change for existing data until someone turns it on through the product (as F-52 and F-53 do). Otherwise it is tier L and needs a flag first. | No flag mechanism exists yet. |
| Monitoring | Errors, latency, DB, duplicates | G8 requires OPS-OBS-001 (structured logs, Sentry) to be deployed; until then G8 is limited to health/readiness, deploy status, Render logs and SQL checks, and is recorded as **partial**. | Observability work is still local, not deployed. |
| Who approves | — | Owner approves G0, G3 (money/law/privacy/policy) and G7. The reviewer agent approves G1, G2, G4, G5, G6, G9 and issues the stage 8 verdict. The implementer never approves its own work. | Matches the agreed roles: one agent implements, the other reviews. |
| Documents per feature | 13 files | Tiered (§3); M uses two files. | Keeps the cost proportional without weakening gates. |
| Release notes | Release notes | `CHANGELOG.md` at the repository root. | No release-notes file existed. |
| Folder | `features/` | `docs/features/` | Keeps all living docs in one tree. |

## 7. Compliance of features already released

| Feature | Released | Gate gaps found in this review | Status |
|---|---|---|---|
| F-52 Branch hours and closures (#85) | 2026-12-07, deploy `dep-dcbdg5sipgvc73bgiqq0` | G0/G3 brief not approved by the owner before build; no independent reviewer verdict before merge; G8 partial (no OPS-OBS); G9 docs (DB map, integration matrix, workflows, API catalog, CHANGELOG) missing | **APPROVED** by the owner 2026-12-07; G8 partial until OPS-OBS-001. [features/F-52/acceptance.md](features/F-52/acceptance.md) |
| F-53 Branch list prices (#86) | 2026-12-07, deploy `dep-dcbdk4rtqb8s73965v50` | Same as F-52; money-adjacent, so G3 needed owner approval and did not get it before release | **APPROVED** by the owner 2026-12-07, pricing rules confirmed; G8 partial. [features/F-53/acceptance.md](features/F-53/acceptance.md) |

From F-54 onward, no feature is built before G0 is approved.
