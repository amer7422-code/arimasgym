# ARIMAS GYM — UI-00B Pull Request and Baseline Reconciliation

**Date:** 11 December 2026  
**Repository:** `amer7422-code/arimasgym` only  
**Verified main baseline:** `d2a983b697b856258085cda7325f71b6ee9ece4c`  
**Purpose:** Reconcile overlapping UI/product-architecture documentation and the directly related delivery PRs before starting another dashboard implementation phase.  
**Status:** Review record and proposed sequencing only. No PR is merged or closed by this document.

## 1. Evidence and decision labels

- **Verified on main:** observed in the current `main` tree at the baseline above.
- **Open PR fact:** observed in GitHub PR metadata or patch.
- **Owner-approved direction:** product decisions recorded in the current owner-direction addenda.
- **Recommendation:** proposed review or delivery order; it is not implementation authorization.
- **Needs verification:** cannot be concluded from the reviewed PR metadata/patch alone.

The repository's current main commit remains `d2a983b697b856258085cda7325f71b6ee9ece4c`. The current React dashboard baseline in PR #140 uses the same SHA. This is the appropriate starting point for the next UI review; do not restart the pre-React dashboard audit.

## 2. Canonical document roles

| Artifact | Current role | Reconciliation decision |
|---|---|---|
| PR #140 — `UI-00-CURRENT-STATE-AUDIT-2026-12-09.md` and related catalog updates | Most recent repository-grounded UI/current-state audit; baseline equals current main | Treat as the current-state reference candidate, subject to normal review. It records what exists and its API/permission limits. |
| PR #167 — `UI-00-OWNER-DIRECTION-ADDENDUM-2026-12-11.md` | Latest owner-directed product-tree and UX decisions | Keep as a separate additive direction document. It must not replace or rewrite verified current-state facts in #140. |
| PR #166 — owner direction and HR design addendum | Latest approved HR design decisions and unapproved proposals | Keep separate from UI-00; reference its HR decisions when the HR workspace is designed. |
| PR #91 — dashboard direction and earlier UI-00 audit | Earlier product direction and pre-cutover extraction/audit material | Historical/reference input only. Its old description of the dashboard/runtime must not be used as current state. Reuse only details not superseded by #140/#167. |
| PR #98 — dashboard blueprint and legacy replacement gates | Earlier blueprint, based on an older post-#96 baseline | Historical/reference input. Its legacy-retirement checklist must be rechecked against the already completed React cutover; do not execute old removal steps blindly. |
| PR #82 — master delivery and architecture plan | Broad delivery-plan proposal and updates to many canonical docs | Useful planning source, but it is based on an older baseline and contains a broad set of changes. Review file-by-file before adoption; update baseline and reconcile stale backlog statements. |
| PR #87 — Feature Development Lifecycle | Process and approval gates | Separate process reference; check its exact owner-approved status and consistency with the simpler product-first gates before making it the governing workflow. |

## 3. Current UI facts versus target direction

### Verified on main

- The staff dashboard is the React + TypeScript + Vite + Tailwind application under `frontend/`, served at `/admin/`.
- The old plain-JavaScript console has been retired; `/admin-v2` is a compatibility redirect.
- The current shell includes Dashboard, Reception, Members, Leads, Cash, Invoices, Audit, Reports, Imports and Administration.
- Current APIs and permission gates remain the source of truth. A target navigation item is not evidence that its domain is implemented.
- The current role system and branch scope must be preserved. Do not infer custom-role support or future HR permissions from the target tree.
- The dashboard audit in #140 maps current screens/actions to APIs and permissions and records current gaps.

### Owner-directed target

The target product tree remains:

1. ARIMAS CORE — identity, access permissions, branches, settings, audit and integration foundations.
2. Members and CRM.
3. Memberships and sales.
4. Finance.
5. Access and attendance.
6. Classes and scheduling.
7. Training and fitness.
8. Retail and inventory.
9. Staff and HR.
10. Reports and analytics.
11. AI intelligence.
12. Shared workflow/integration capabilities.

This is a product architecture map, not a statement that every module is live. Keep the navigation simple and expose only capabilities that have a real workflow, API, permission and acceptance evidence.

## 4. UI-related PR lineage and classification

| PR | Observed purpose / lineage | Reconciliation |
|---|---|---|
| #91 | Earlier dashboard direction plus generated UI-00 audit and extraction scripts; pre-cutover assumptions | Do not treat as current-state authority. Preserve useful owner direction only where not superseded. |
| #98 | One-file dashboard blueprint, older baseline after #96 | Compare unique requirements against #140 and #167; legacy-removal operations need fresh verification. |
| #140 | Current dashboard audit, based on current main SHA; 18 files changed | Primary current-state audit candidate. Review for factual accuracy and merge only through explicit approval. |
| #167 | Owner-direction addendum referring to #140, #91 and #98 | Additive owner-direction record. Keep distinct from the current-state audit. |
| #142 | Permission-aware URL-addressable workspaces | Source implementation PR; consolidated runtime integration is #149. |
| #143 | Shared UI primitives | Independent UI design-system refactor candidate; inspect and review separately. |
| #145 | Membership register spec aligned with implementation | Documentation support for membership workspace. |
| #146 | Subscription register API contract | Contract source; implementation is included in consolidated #149. |
| #147 | Subscription register API implementation | Included in #149; avoid merging as a second copy. |
| #148 | Subscription register UI | Included in #149; avoid merging as a second copy. |
| #149 | Consolidated URL workspace + subscription register integration, based directly on main | Preferred single integration candidate for the #142/#147/#148 feature set. |
| #150 | Plans/pricing workspace, based on #149 | Dependent PR; review only after its #149 base is accepted and integrated. |
| #151 | Branch-switch stale-response browser regression | Independent regression protection; review against current branch-isolation behavior. |
| #152 | Member-profile deep links | Independent feature candidate; check overlap with #142 route handling before choosing an integration path. |

### Important stacked-PR rule

A PR whose base is another open PR is not independently based on main. Do not merge it directly or assume it can be reviewed in isolation. For the membership register, #149 is explicitly the consolidated main-based integration; #150 depends on #149. The source PRs #142, #147 and #148 should be treated as lineage/input, not as three additional runtime merges.

## 5. Non-UI delivery lines that can affect dashboard sequencing

These are not part of UI-00B's proposed dashboard implementation, but they affect future screens and must not be mistaken for completed product capabilities:

- #132 and #133 both describe an Outbox dispatcher/worker implementation on separate branches. Compare their exact code and dependency histories before selecting one. Do not enable a worker or configure production services from this documentation review.
- #158–#160 and #162 extend worker operational readiness/heartbeat and acceptance coverage on stacked branches. They depend on earlier EVT-002 work and need a single dependency-aware review.
- #138–#139 and #161–#163 are two notification implementation lineages. #163 is a narrower member-owned subscription-notice slice; it must be reconciled with the broader notification APIs/schema branch before any duplicate schema or consumer is integrated.
- #154 and #158 are stacked on dispatcher branches, not independent main-based documents.
- #165 is a separate member self-registration specification. It should be reviewed with authentication and member-onboarding contracts, not silently folded into the dashboard blueprint.

This section records review dependencies only. It does not authorize enabling integrations, adding providers, changing production configuration, or merging implementation branches.

## 6. Conflicts and stale-reference risks

1. **Baseline drift:** #82 and several older documents refer to `343d243` or earlier commits. Their status claims must be refreshed against `d2a983b` before becoming authoritative.
2. **React cutover drift:** #91 and older UI material describe the pre-cutover console. The current runtime is React at `/admin/`.
3. **Duplicate UI-00 documents:** #91, #98, #140 and #167 have different purposes. Keep them separated into historical direction, historical blueprint, verified current-state audit and latest owner-direction addendum.
4. **README status:** main README still contains a 2026-12-04 status statement. A later documentation reconciliation should update it only after verifying every linked status statement and not merely change the date.
5. **Feature state:** no future domain (HR, POS/inventory, classes, training, mobile apps, AI workflows, biometric adapters) should be described as implemented without code, API, permission and test evidence.
6. **HR design:** #166's approved HR-002E/F decisions and proposed HR-002G content must remain distinguished. Dashboard navigation does not create HR tables, APIs or permissions.
7. **QR identity vs access token:** a stable profile identity code and a short-lived signed access/login QR are different concepts. Do not collapse them into one token or imply the stable staff QR already exists.

## 7. Recommended next sequence

1. Review #140 as the current-state UI-00 audit against its exact `d2a983b` baseline.
2. Review #167 as an additive owner-direction record; retain the simple product tree, dashboard-only global search, floating quick-search elsewhere, and background barcode/QR scanning behavior as target decisions, not implemented claims.
3. Review #166 separately for HR scope and the distinction between approved and proposed design.
4. Reconcile #91/#98 as historical sources; extract only unique requirements that remain valid. Do not merge both wholesale.
5. Review #143 shared UI primitives and #149 consolidated membership workspace as separate implementation candidates, with #150 dependent on #149.
6. After these reviews, prepare the next screen-level contract: page → action → API → permission → data owner → validation/error states → acceptance tests. Do not start a screen whose required backend contract or permission is missing.

## 8. Non-actions and safety

- No PR was merged, closed, rebased, or retargeted by this reconciliation.
- No source code, Prisma schema, migration, API, permission, CI, secret or production setting was changed.
- No tests, GitHub Actions, deployment, worker, or paid service was run.
- This document is a review artifact, not an approval to merge or implement any candidate PR.

## 9. Review checklist

- [ ] Confirm #140's current-state statements against main and its linked evidence.
- [ ] Confirm #167's owner-direction content is additive and does not misstate implementation.
- [ ] Confirm #166's approved/proposed HR distinction remains intact.
- [ ] Compare unique requirements in #91 and #98 with #140/#167.
- [ ] Select one membership integration path (#149) and preserve its dependency relationship with #150.
- [ ] Reconcile the duplicate EVT-002 and notification lineages separately.
- [ ] Update stale README/backlog baselines in a dedicated, evidence-backed documentation change.
- [ ] Obtain explicit owner approval before merging or closing any PR.
