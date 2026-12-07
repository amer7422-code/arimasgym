# ARIMAS GYM — GitHub PR Reconciliation

**Audit date:** 2026-12-07  
**Repository:** `amer7422-code/arimasgym`  
**Current main baseline observed:** `343d243ffdad2051eae2ad86bf4ed2c4c273006f`  
**Scope:** GitHub branch/PR metadata, changed-file inventories, commit comparisons, selected diffs/comments, and available CI run metadata. No local worktree, production database, deployed runtime or physical device was inspected.

## Executive result

The current documentation work is a sequential two-PR chain, while the UI filter PR is stale and diverged from current main:

- **PR #82** is a Draft documentation-only change directly based on the observed main SHA.
- **PR #83** is a Draft documentation-only child of PR #82. It carries the AI architecture and governance update and must not be merged ahead of its parent.
- **PR #75** is an open non-Draft code PR whose base is seven commits behind current main; its head and main have diverged. It also has a confirmed UI-label defect noted in review.

No PR was merged or retargeted during this audit. No application code, Prisma schema, migration, Render configuration, secret or production database was changed.

## 1. Main baseline

| Item | Observed |
|---|---|
| `main` SHA | `343d243ffdad2051eae2ad86bf4ed2c4c273006f` |
| Main commit message | Baseline used by PR #82 |
| PR #82 base | Exact current main SHA |
| Main changed during this audit | No write was made to main |
| Historical reconciliation | `MAIN-RECONCILIATION-v1.2.1.md` remains explicitly tied to its older `4226731` baseline; it was not rewritten as if it were a fresh source audit |

The historical reconciliation is not the current evidence snapshot. `MASTER-FEATURE-CATALOG.md` and the new PR reconciliation report identify the 343d243 baseline and current PR relationships.

## 2. PR #82 — master delivery and architecture plan

| Field | Observed |
|---|---|
| State | Open, Draft |
| Base | `main` |
| Base SHA | `343d243ffdad2051eae2ad86bf4ed2c4c273006f` |
| Head | `920dd64ff428eb730e0dfc2b04a112bb0ae2e4d9` |
| Comparison | 1 commit ahead, 0 behind |
| Changed files | 23; README and documentation only |
| GitHub Actions CI | Run 47763866766 — completed SUCCESS |
| Additional status | Devin Review — success |

### Content observed

- Adds the master delivery/architecture plan.
- Reorders the backlog around protecting the core, finance, mobile, scheduling, commerce, HR and device/offline work.
- Refreshes the feature catalog and multiple architecture/API/database/RBAC/integration documents to the 343d243 baseline.
- Keeps the old main reconciliation as a historical snapshot with an explicit stale-baseline warning.
- States that no application code, tests, Prisma schema or migrations are changed.

### Assessment

PR #82 is a suitable parent documentation baseline for the next review, subject to final human review of its architectural decisions. Its successful CI validates repository checks for that commit; it does not prove production readiness or all operational workflows.

## 3. PR #83 — AI architecture and governance

| Field | Observed |
|---|---|
| State | Open, Draft |
| Base | `docs/master-delivery-architecture-plan-2026-12-07` (PR #82 branch) |
| Base SHA | `920dd64ff428eb730e0dfc2b04a112bb0ae2e4d9` |
| Head | `d26c36904509dd75f27f85b9c502375a54cd604d` |
| Comparison | 5 commits ahead, 0 behind its parent |
| Changed files at audit start | 10 documentation files |
| GitHub Actions CI | Run 47846583755 — completed SUCCESS |
| Additional status | Devin Review — success |

### Content observed

- Adds the AI architecture/governance specification.
- Adds the read-only Management Assistant as the first Product AI use case.
- Separates Development Agents from Product AI and retains the controlled/provider-agnostic decisions.
- Adds EPIC P to the execution backlog and links the target architecture from master documents.
- No AI runtime code, routes, provider secrets, tables, Prisma migrations or production configuration are added.

### Corrections made during this audit on the PR #83 branch

1. API catalog: removed the inaccurate claim that concrete `/ai/*` routes are already listed in §4 of the AI architecture. No route path or DTO is approved; AI-API-001 must design it before implementation.
2. Event catalog: removed speculative AI event names, including action-approval events. The first read-only assistant does not require domain events; AI audit metadata is not an outbox event.
3. RBAC catalog: removed speculative `ai.*` permission names and the nonexistent AI-TOOLS-001 reference. The first release is planned to reuse existing `report.view` and server-enforced branch scope, subject to endpoint mapping before implementation.
4. Feature catalog: separated the read-only Management AI Assistant (PLANNED) from WhatsApp automation (DECISION REQUIRED), rather than treating the two as one undecided capability.
5. Backlog: recorded AUD-BASE-001 as PARTIAL, with this report as evidence. Local worktree inspection is still outstanding.

These are documentation corrections only. They do not create AI APIs, permissions, events, providers or persistence.

### Dependency / merge order

PR #83 is based on the PR #82 branch. Do not merge PR #83 independently ahead of #82. After PR #82 is reviewed and merged, retarget/reconcile PR #83 against the resulting main, re-check its diff for duplicate or missing changes, and rerun CI before considering it ready.

## 4. PR #75 — configurable expiring-subscription report filter

| Field | Observed |
|---|---|
| State | Open, not Draft |
| Base | `main` at `cfc9121b05f2430418a1956cd7cf6c95c3b7aad1` |
| Head | `7cb8129cd062f70eac772e57037b0db76dc10cc6` |
| Base to current main | Current main is 7 commits ahead of the PR base |
| Current main vs PR head | Diverged: PR head has 3 unique commits; current main has 7 unique commits |
| Changed files | `admin/app.js`, `test/ui/admin.spec.cjs` |
| GitHub Actions CI | Run 47740515644 — completed SUCCESS |
| Additional status | Devin Review — success |

### Functional review

The PR makes the expiring-window configurable from 0–90 days, encodes the date query values, passes the selected range to the report APIs, and adds a browser test for the query parameters.

### Confirmed review finding

The UI heading remains hard-coded as `تنتهي خلال 7 أيام`. When the user selects another window (for example, 14 days), the data query changes but the heading remains 7 days. The current browser test asserts request parameters but does not assert that the visible heading follows the selected value.

### Required action

- Rebase or otherwise reconcile PR #75 onto current main before merge; do not merge its stale/diverged base as-is.
- Change the heading to reflect the selected `days` value, with correct Arabic singular/dual/plural wording.
- Add a browser assertion for the displayed heading at a non-default value.
- Re-run CI after reconciliation and inspect the resulting diff for conflicts/regressions.

No code change to PR #75 was made during this audit.

## 5. Cross-PR findings and decisions

| Finding | Severity | Decision |
|---|---|---|
| PR #83 depends on PR #82 | Merge-order blocker | Keep the chain; merge/reconcile parent first |
| PR #75 base is stale and diverged | Merge blocker | Rebase/reconcile and re-test before merge |
| PR #75 heading does not follow selected window | UI correctness defect | Fix and add browser assertion |
| Historical main reconciliation still describes 4226731 | Documentation risk if misread | Preserve it as historical; use current baseline report/catalog |
| PR #83 had speculative API route, event and permission references | Documentation inconsistency | Corrected in this PR #83 branch |
| Local worktree state was not inspected | Audit limitation | Resolved: inspected in §8; unpushed 6-commit stack recorded, 3 doc conflicts identified |

## 6. Current action order

1. Review and approve PR #82 as the parent architecture/documentation change; do not merge solely because CI is green.
2. Retarget/reconcile PR #83 after #82 merges, inspect the final combined diff, and rerun CI.
3. Rebase PR #75 onto current main, fix the heading and test, then rerun CI.
4. Local worktree inspected (§8). Rebase the local stack after #82/#83 merge and submit it as separate PRs.
5. Only after the reconciliation and architecture plan are accepted, start code-level P0 tasks. AI runtime implementation remains gated by AI-SEC-001, AI-USE-001, AI-DATA-001 and the pilot acceptance dataset.

## 7. Audit limitations

- This audit used GitHub connector metadata and file/diff content. It did not inspect local worktrees or execute repository commands locally.
- CI run success is recorded from GitHub Actions metadata; no claim is made that the current deployed service or production database was tested.
- Devin Review status is a separate check and is not treated as a substitute for code review or product acceptance.
- No PR was approved, marked ready, merged, rebased, or retargeted as part of this audit.

## 8. Local worktree inspection (added 2026-12-07)

Inspected by the second agent in its own workspace (`/home/claude/arimasgym`), with repository commands run locally. Read-only for this report: no commit was pushed to `main`, no PR was merged, no production change was made.

### 8.1 State

| Item | Result |
|---|---|
| Uncommitted changes | None in tracked files. A plugin hook had edited `.gitignore`; it was reverted, not committed |
| Stashes | 0 |
| Local `main` | `3f6e200`, an ancestor of `origin/main` (stale pointer only; no local-only commits) |
| Merged-PR branches (#74, #76–#81) | Present locally, already in `origin/main`; no unmerged work on them |
| `pr75` | Local copy of the PR #75 head `7cb8129`; no local edits |
| Unpushed work | One stacked series of 6 commits on top of `origin/main @ 343d243` (below) |

### 8.2 Unpushed local stack (not in any PR)

| Commit | Branch | Task | Contents |
|---|---|---|---|
| `dbea66f` | `docs/stage0-reconcile` | Stage 0 / AUD-002 | Backlog reconciled with #74–#81, deployment identity, four ADRs (`docs/adr/001–004`) |
| `6f09198` | `ops/backup-restore-drill` | OPS-BACKUP-001 | Encrypted nightly `pg_dump`, monthly restore drill workflows, restore verification SQL, runbook |
| `d1cf5bd` | `ops/observability` | OPS-OBS-001 | JSON logs with redaction, HTTP access log, 5xx logging, optional Sentry, runbook |
| `37d88fa` | `sec/mfa-owner-recovery` | SEC-004b | Staff TOTP MFA (OWNER/BRANCH_MANAGER/ACCOUNTANT), recovery codes, owner MFA reset, `owner-recover` CLI, console flows, ADR 005, **migration `20261207130000_staff_mfa`** |
| `c285789` | `sec/dependency-gate` | SEC-005 | `npm run audit:gate` with dated allowlist (two Prisma-CLI advisories until 2027-01-31), Dependabot, CI step |
| `068e425` | `ops/runbooks` | OPS-RUNBOOK | `docs/OPS-RUNBOOK.md` (deploy, migration, rollback, incident, secrets rotation) |

Local evidence on `068e425` (scratch PostgreSQL; **not** GitHub CI): unit 100/100, e2e 98/98, Playwright dashboard tests 18/18, lint, typecheck, `api:verify`, `audit:gate` all passing. A real-Chrome smoke run of the MFA enrolment and login flows passed with no console or CSP errors. The scheduled backup and restore-drill workflows have not run (need repository secrets and a push).

### 8.3 Overlap and conflicts with #82 / #83

The local stack changes 60 files. Three overlap with #82/#83 and will conflict on rebase:

- `docs/EXECUTION-BACKLOG-v1.2.1.md`
- `docs/MAIN-RECONCILIATION-v1.2.1.md`
- `docs/EVENT-CATALOG.md`

ADR numbering: the local stack introduces `docs/adr/001–005`; #82/#83 add no ADR files, so there is no number collision today.

### 8.4 Decisions

- Merge #82 and #83 first; then rebase the local stack onto the new `main` and submit it as separate PRs, one per task, resolving the three documentation conflicts in favour of the merged plan.
- The SEC-004b PR is a production migration and needs, before merge: `MFA_ENCRYPTION_KEY` set on Render, a Neon backup branch, and a migration rehearsal on a Neon branch. Without the key the new instance refuses to start (Render keeps the previous one serving).
- With this section, local worktree inspection is complete. AUD-BASE-001 can be marked DONE once #82 and #83 are reviewed.
