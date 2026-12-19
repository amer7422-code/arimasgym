# ARIMAS GYM — UI-00B Open Pull Request Reconciliation

**Date:** 11 December 2026  
**Repository:** `amer7422-code/arimasgym`  
**Audited main:** `d2a983b697b856258085cda7325f71b6ee9ece4c`  
**Open PR count:** 44 in the inventory snapshot taken immediately before creating PR #168; 45 open after PR #168 was opened  
**Status:** Evidence-based triage and recommended order; no PR merge or closure performed.

## 1. Purpose and safety

This document compares the open pull requests with the current mainline and identifies duplicate work, stacked dependencies, stale baselines, conflicting implementation alternatives and candidate review order.

It is a triage document, not an approval to merge. A PR being open, non-draft, or mergeable does not prove that its code is correct, tested on the current base, secure, or approved for production.

No Actions workflow was triggered, no tests were run, no PR was merged or closed, and no production service, secret, database or deployment setting was changed.

Evidence labels:
- **VERIFIED:** observed in GitHub PR metadata, changed-file lists, patches or current main source.
- **RECOMMENDATION:** suggested disposition, not an owner-approved merge decision.
- **NEEDS REVIEW:** requires detailed code/test/security review before acceptance.

## 2. Mainline facts

- Latest commit returned by the repository's recent-commit query: `d2a983b697b856258085cda7325f71b6ee9ece4c`.
- The React staff dashboard is already the canonical app under `/admin/`; `/admin-v2/` is a compatibility redirect. PR #119 delivered the cutover; PR #141 delivered grouped navigation.
- Current UI-00 evidence is already present in PR #140, including current screens, backend ownership, permissions, gaps, screen/action/API crosswalk and test evidence.
- The repository's current Outbox persistence primitives exist on main, but the parallel open PRs propose different dispatcher/worker implementations. Do not describe any open implementation as merged or production-enabled.
- PR #166 and the revised PR #167 remain separate draft documentation proposals.

The main SHA above was also the base SHA returned when PR #167 was created. Refresh it again before any future merge because main may advance.

---

## 3. Pull request inventory and recommended disposition

### 3.1 Reports and legacy UI

| PR | Subject | Verified scope / dependency | Recommendation |
|---|---|---|---|
| #75 | Configurable expiring-subscription report filter | Changes legacy `admin/app.js` and legacy Playwright test; currently non-mergeable. The patch edits the old plain-JS console, while main now uses React at `/admin/`. | **Do not merge as-is.** Treat as superseded by the React cutover. If the 0–90 day filter is still wanted, specify and implement it in the current React Reports workflow with current tests. |

### 3.2 Architecture, feature tree, UI blueprint and process documentation

| PR | Subject | Verified scope / dependency | Recommendation |
|---|---|---|---|
| #82 | Master delivery and architecture plan | 23 documentation files; baseline `343d243`; broad edits to README, master spec, feature catalog, backlog, API, database, domain, RBAC and UI docs; non-mergeable. | **Do not merge wholesale.** It is a large historical consolidation candidate. Compare each document against current canonical docs and main; selectively port still-valid material only. |
| #83 | AI architecture and governance | 12 docs/files; stacked on #82 branch. | **Keep dependent on #82.** Review provider-agnostic AI decisions and current owner limits; do not merge directly to main while its base is another PR branch. |
| #84 | Feature tree and intake | 3 files; 113 features / 15 domains; stacked on #83. | **Keep dependent on #83.** Use as source material for the domain catalog, but reconcile feature status against current main before adoption. |
| #87 | Feature Development Lifecycle | 12 documentation files; non-mergeable. | **Review separately.** Useful process reference, but simplify its gates to the owner's Product-First, Security-Gated Execution approach; preserve owner approvals for money, law, privacy and policy. |
| #88 | F-54 rooms, zones and resources | Specification-only; explicitly waits for G7 and says no code before G0. | **Park.** Do not implement scheduling resources until the scheduling feature is prioritized and its G0/G7 approvals are complete. |
| #91 | Original dashboard/product direction and audit | 5 files; audit baseline `0d97762`, predates React cutover. | **Historical source, not current UI-00.** Preserve useful owner direction, but do not merge its old current-state audit as the latest audit. |
| #98 | Dashboard blueprint and legacy retirement plan | One large blueprint; baseline after PR #96; describes React at `/admin-v2/` and old migration status. | **Do not merge as-is.** Useful target IA and operation tracker, but its route and migration state are stale after PR #119. Extract useful target design into the current blueprint after correction. |
| #131 | React cutover and EVT-002 readiness reconciliation | Two docs; updates UI-15 and event readiness statements. | **Review alongside #140 and the selected EVT-002 implementation.** Some React cutover content overlaps #140; event readiness wording must match the final worker decision. |
| #140 | Post-cutover current dashboard audit | 18 docs; current audit baseline `d2a983b`; includes screen inventory, domain ownership, schema evidence, RBAC, UI gaps, action/API crosswalk and test evidence. Non-draft, mergeable at last metadata read. | **Preferred candidate for the canonical current-state UI-00 source.** It is still open and unmerged. Review its 18-file diff carefully before accepting it. One related document, `UI-002-DASHBOARD-INFORMATION-ARCHITECTURE.md`, still labels `60cf74a` as its current audit baseline while the UI-00 audit uses `d2a983b`; reconcile the intended baseline. README's status paragraph is also dated 2026-12-04 and should be refreshed only after a full evidence-backed status review. Do not create a competing audit document. |
| #166 | Owner direction and HR design addendum | Two documentation files; records simplicity-first, approved HR-002E/F and proposed HR-002G. Draft; separate topic. | **Keep separate for review.** Do not merge until the documentation is checked against canonical HR/architecture references. |
| #167 | UI owner direction addendum (revised) | Now narrowed from a duplicate audit to one supplemental owner-direction document; README distinguishes PR #140 current-state audit from this addendum. Draft. | **Keep as the target-direction supplement.** Review for consistency with #140 and #166; do not treat it as another current-state audit. |

### 3.3 Outbox / event worker alternatives and notifications

| PR | Subject | Verified scope / dependency | Recommendation |
|---|---|---|---|
| #132 | Guarded PostgreSQL Outbox worker | Adds `outbox-consumer.registry.ts`, `outbox-dispatcher.service.ts`, separate worker module/entrypoint and tests; base main. | **Implementation alternative A.** Review safety, lifecycle and tests; do not merge alongside competing dispatcher implementations. |
| #133 | Gated Outbox dispatcher runtime | Adds dispatcher/registry/worker and runbook using overlapping `outbox-dispatcher.service.ts`, `outbox-consumer.registry.ts`, `outbox.module.ts`; base main. | **Implementation alternative B, overlapping #132.** Select one design after a focused code review; do not merge both as independent implementations. |
| #134 | ConsumerInbox rollback and retry test | Test-only Outbox integration coverage; separate from #133. | **Potentially reusable test.** Port or retain only after selecting the canonical worker and confirming the test exercises the final contract. |
| #135 | Firebase backend adoption and agent skills | Documentation and repository agent guidance; introduces Firebase adoption direction. | **Hold.** Firebase is a provider-specific architectural decision; do not make it the ARIMAS default without an explicit owner decision consistent with provider agnosticism. |
| #136 | Internal-first notification center | Documentation for internal inbox-first delivery and deferring FCM/WhatsApp. | **Review as notification policy input.** Reconcile with #154 and the chosen first notification slice; avoid parallel contradictory channel plans. |
| #137 | Firebase project/apps and Web SDK setup | SDK/config changes and Firebase project/provider setup; PR body states provider configuration was applied externally. | **Hold; high scrutiny.** Verify any external Firebase state and credentials separately; do not merge or enable sign-in until provider adoption, privacy, security and operational ownership are explicitly approved. |
| #138 | Internal notification persistence schema | Adds generic notification persistence tables/enums/preferences and Prisma migration. | **Schema candidate only.** Compare against the narrower Member-owned notification design in #163 before choosing a model; do not merge both models by default. |
| #139 | Internal notification APIs and consumer | Builds staff/member inbox APIs and generic `NotificationRecipient` model assumptions on the notification schema branch. | **Alternative notification implementation.** Review ownership, branch scope, event handling and duplication against #163; do not combine blindly. |
| #153 | Consumer-scoped Outbox dispatcher foundation | Adds `outbox.dispatcher.ts`, handler registry and worker; base main; a separate implementation path from #132/#133. | **Implementation alternative C / base of a stack.** Compare against #132 and #133; select one dispatcher architecture before accepting downstream PRs. |
| #154 | Notification channel architecture | Documentation branch based on #153. | **Review after worker choice.** Preserve internal-first and provider-agnostic boundaries; external channels need consent, privacy and failure-isolation contracts. |
| #155 | Dead-letter unsupported event schemas | Changes dispatcher and Outbox service on top of #153. | **Stacked dependency.** Consider only if #153 is selected. |
| #156 | Outbox polling backoff | Changes worker polling on top of #155. | **Stacked dependency.** Consider only after #153/#155. |
| #157 | Bounded Outbox concurrency | Changes worker and dispatcher on top of #156. | **Stacked dependency.** Review lease timing and bounded claims; consider only after its parent stack. |
| #158 | Worker operations readiness contract | Documentation on top of #157. | **Stacked documentation.** Keep operational readiness separate from code presence; require metrics, supervision and runbook before production enablement. |
| #159 | Worker heartbeat and poll outcomes | Adds schema/migration and heartbeat service on top of #158. | **Stacked schema/runtime change.** Review migration, lifecycle, retention and worker identity before acceptance. |
| #160 | Owner-only worker heartbeat API | Adds controller, OpenAPI, permission matrix and tests on top of #159. | **Stacked API.** Review data minimization and authorization; do not merge without the complete selected worker stack. |
| #161 | NOT-002 first member in-app notice spec | One feature specification; based on #160 stack. | **Keep as a narrow use-case proposal.** Confirm owner approval and align with member-owned notification model. |
| #162 | ConsumerInbox rollback/concurrency tests | Test-only change based on #160. | **Potentially reusable test.** Rebase/port only after dispatcher implementation is selected. |
| #163 | Member-owned subscription-sold notice | Adds dedicated `MemberNotification` model/migration, member API and handler; based on #161 and the #153–#160 worker path. | **Narrow notification implementation candidate.** It intentionally differs from generic #138/#139. Decide one member notification ownership model before merging either path. |

**Outbox architecture decision required:** #132, #133 and #153 are three competing worker/dispatcher implementations touching the same event subsystem. The #153 → #155 → #156 → #157 → #158 → #159 → #160 chain is internally stacked; #161 and #162 depend on #160, and #163 depends on #161. Do not merge individual children ahead of their parents, and do not merge competing alternatives together.

**Notification model decision required:** #138/#139 implement a generic notification inbox path; #163 implements a focused Member-owned notice path. They may serve different future scopes, but the ownership, event idempotency, retention and API boundaries must be reconciled before both are adopted.

### 3.4 Dashboard and membership UI implementation stack

| PR | Subject | Verified scope / dependency | Recommendation |
|---|---|---|---|
| #142 | URL-addressable workspaces | Hash routes and browser history; included in consolidated #149. | **Do not merge separately if #149 is selected.** Treat as a source PR for #149. |
| #143 | Shared dashboard interface primitives | Shared headers, panels, alerts, loading/empty states and adoption in workspaces; independent main-based UI refactor. | **Review candidate.** Exact-head CI succeeded on `d687482cf1fcfc3b12f9f18802c376fd3ef06a9f`. Check visual consistency, accessibility and no workflow regressions; may proceed independently of subscription-register stack. |
| #144 | Subscription action refresh recovery | Prevents repeating committed mutation when subsequent profile refresh fails; independent focused bugfix; CI success claimed in PR body. | **High-priority review candidate.** Exact-head CI succeeded on `a941b3d507f87f690088120940aa3c7ca5d9cf60`. Inspect mutation recovery behavior before merge. |
| #145 | Membership register spec alignment | One feature document; describes member-owned subscription register and sequence. | **Documentation overlap check.** Compare with the feature spec already included by #149; keep one canonical spec. |
| #146 | Subscription register API contract | One API contract proposal for read-only `GET /subscriptions`. | **Superseded in part by implementation candidate #149.** Retain only if it adds contract detail not already present in OpenAPI and feature docs. |
| #147 | Member-owned subscription register API | Backend controller/service/DTO/response, OpenAPI and tests; incorporated into #149. | **Do not merge separately if #149 is selected.** Source PR for #149. |
| #148 | Subscription register React workspace | React page and tests; stacked on #147 and incorporated into #149. | **Do not merge separately if #149 is selected.** Source PR for #149. |
| #149 | Consolidated URL workspaces + subscription register | Base main; integrates #142, #147 and #148 in one 13-file change. | **Preferred integrated membership-register candidate.** Exact-head CI succeeded on `a7da647a9d7cbd62d33064f4f4e12c51a69cc4f6`. Review as one unit; do not also merge #142/#147/#148 separately. |
| #150 | Subscription plans and pricing workspace | Built on #149; moves plan catalogue/pricing from Administration into a dedicated workspace. | **Stacked on #149.** Exact-head CI succeeded on `a8fb5745e85ac82e4ed901cfa2d45e15717f2a21`. Review only after #149 is accepted; preserve existing plan/branch-price APIs. |
| #151 | Stale branch-response regression | Browser test built on #150. | **Stacked test.** Exact-head CI succeeded on `9a5cbc91d3ea3b0f969aeecdc554b7674c6a74d5`. Merge/rebase after #150; protects branch switching from stale responses. |
| #152 | Member profile deep links | Deep-link support built on #151. | **Stacked UI change.** Exact-head CI succeeded on `b57d1310833ea15bac08970883b324aa914cfbd8`. Review after #151 and confirm canonical member permission gate. |

**Membership stack:** #149 → #150 → #151 → #152. PR #149 consolidates #142 + #147 + #148. Do not merge those component PRs separately if the consolidated PR is chosen.

### 3.5 Other independent or owner-facing work

| PR | Subject | Verified scope / dependency | Recommendation |
|---|---|---|---|
| #75 | Report filter | Legacy UI patch; covered above. | Do not merge as-is. |
| #164 | Cancel superseded PR CI runs | One workflow configuration change intended to reduce redundant Actions usage after account spending-limit failures. | **Review candidate, no workflow execution now.** Inspect concurrency/cancellation semantics and ensure required checks are not skipped; do not trigger Actions just to test during this audit. |
| #165 | Member self-registration and temporary app sign-in spec | One feature spec; records owner decisions for phone-based temporary credentials and bank-transfer registration notice. | **Keep as spec only.** Security review is mandatory for the temporary password rule, account enumeration, rate limiting, OTP/verification, password reset and separation from staff identity before implementation. |

---

## 4. Dependency and conflict map

### 4.1 Architecture / product documentation

`#82 → #83 → #84`

- #82 is a broad, non-mergeable documentation consolidation based on an old main SHA.
- #83 and #84 are stacked on its branches and cannot be treated as independent mainline PRs.
- #87 is a separate process document and needs simplification/reconciliation.
- #91 and #98 are historical UI direction/blueprint sources.
- #140 is the strongest current-state audit source at the current baseline.
- #167 is now a supplemental owner-direction addendum, not another audit.
- #166 is the HR/owner-direction supplement.

### 4.2 Membership UI

`#149 → #150 → #151 → #152`

`#149` consolidates source work from #142, #147 and #148. The sources should not be merged separately if the consolidated integration is selected. #145 and #146 are documentation/contract sources to reconcile with the files already included in #149.

### 4.3 Outbox and notification stack

Alternative worker implementations:
- #132 — isolated worker using `outbox-dispatcher.service.ts`.
- #133 — overlapping isolated worker/runtime using the same service/registry file family.
- #153 — separate dispatcher design using `outbox.dispatcher.ts`, which forms the base for the later stack.

Stacked branch:
`#153 → #155 → #156 → #157 → #158 → #159 → #160`

Downstream:
- #154 is based on #153.
- #161 and #162 are based on #160.
- #163 is based on #161.

Notification persistence/API alternatives:
- #138 schema → #139 generic notification API/consumer.
- #161 spec → #163 focused Member-owned subscription notice.

The two notification paths have different persistence ownership. Decide whether to adopt one narrow Member-owned slice first or a generalized staff/member inbox, and design any later expansion as a compatible evolution rather than creating parallel sources of truth.

---

## 5. Recommended review order

This is a recommendation for review, not a merge authorization.

1. **Documentation authority:** reconcile #140, #167 and #166; then selectively harvest useful material from #82/#83/#84/#87/#91/#98/#131. Avoid merging stale snapshots wholesale.
2. **Independent UI safety fixes:** inspect #144 and #143. Confirm exact-head CI evidence and current-base behavior.
3. **Membership integrated stack:** review #149 first; then #150, #151 and #152 in dependency order. Reconcile #145/#146 and source PRs #142/#147/#148 to avoid duplicate merges.
4. **Outbox architecture selection:** compare #132, #133 and #153, choose one implementation path, then review only its dependent stack. No production enablement until a supervised worker, heartbeat/readiness, metrics/alerts, runbook, retry/dead-letter operations and consumer idempotency are verified.
5. **Notification model selection:** compare #138/#139 with #161/#163 and #136/#154. Approve the smallest useful first slice; do not add generic notification tables and Member-specific tables without a clear ownership boundary.
6. **Independent operations:** review #164 without running Actions; review #165 security risks; park #88 until scheduling is prioritized.
7. **Superseded work:** close or mark superseded only after owner confirmation and after confirming all useful changes have been preserved elsewhere. No closures were made in this pass.

---

## 6. Merge safety checklist

Before any individual PR is merged:
- Refresh current main SHA and compare exact PR base/head.
- Inspect full diff and changed files, including migrations and generated OpenAPI.
- Confirm no stacked child is being merged without its parent.
- Confirm no parallel alternative is also being merged.
- Verify exact-head CI and required checks; do not infer from a different SHA or older run.
- Review authorization, branch scope, idempotency, audit and data ownership.
- Review migration forward/backward safety and production deployment implications.
- Confirm explicit owner approval for money, law, privacy, identity, provider adoption and policy changes.
- Keep production deployment and external provider configuration as separate approvals.

---

## 7. Current decision summary

| Area | Current conclusion |
|---|---|
| Mainline | Stable reference at `d2a983b` during this audit |
| Current UI-00 audit | Prefer #140 as the current-state evidence source |
| Latest owner product direction | Keep #167 as a supplemental addendum, not a duplicate audit |
| HR decisions | Keep #166 separate; HR-002E/F approved, HR-002G remains proposed |
| Legacy report filter #75 | Superseded by React cutover; port only if still required |
| Architecture docs #82–#84 | Large stacked historical plan; selective reconciliation only |
| Membership UI | #149 is the consolidated candidate; #150–#152 are stacked successors |
| Outbox | Three competing implementation approaches; select one before merge |
| Notifications | Generic #138/#139 and focused #163 need a single ownership decision |
| Firebase #135/#137 | Hold pending explicit provider adoption/security review |
| Tests / CI / deployment | None executed by this reconciliation |

**No PR was merged or closed by this document. No tests, Actions workflows, migrations or deployments were run.**
