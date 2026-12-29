# ARIMAS GYM — Development Context & Change Registry

**Document ID:** ENG-CONTEXT-001  
**Status:** Proposed operating record; creation does not imply owner adoption  
**Owner:** ARIMAS Product Owner  
**Scope:** Cross-branch engineering changes, feature handoffs, decision rationale and evidence pointers

## 1. Purpose and authority

This is the canonical **index of material engineering changes and their handoffs**. It lets any contributor discover the latest work by branch, Feature ID, domain, workflow or screen without reconstructing context from chat history.

It is not the source of product requirements, feature behavior, implementation truth, API contracts, permissions, event schemas, verification levels, release authorization or production state. It grants no permissions. The owner's latest explicit instruction and owner-approved decisions remain controlling.

| Concern | Canonical owner | Registry role |
|---|---|---|
| Owner direction and approval | Latest explicit owner decision | Record exact authorization and scope; never infer it |
| Product scope, architecture, business rules | Master System Execution Specification and scoped approved ADRs | Link affected sections and decisions |
| Engineering method and quality | EEP-001 (proposed until adopted) | Link applicable process and acceptance requirements |
| Mission permissions | Owner instructions and adopted repository policy; AGENTS.md v2 remains proposed | Record grants and exclusions |
| Harness design | Harness Engineering Architecture | Link mission evidence |
| Per-mission continuation | Agent Context Handoff | Reference Change ID and registry entry |
| Feature scope and feature state | Master Feature Catalog and feature specifications | Link Feature IDs; do not duplicate status |
| Requirement-to-evidence mapping | Requirements Traceability Matrix (DOC-007) | Link requirements and evidence rows |
| API, event, permission, data and workflow contracts | Their respective canonical catalogs | Link affected contracts only |
| Current main implementation | Exact inspected main code/schema/tests and Main Reconciliation | Record baseline SHA |
| Planned work and dependencies | Execution Backlog (historical unless refreshed) | Link work items; do not become another backlog |
| PR and CI facts | GitHub PR and workflow run for exact head SHA | Record links, run IDs and conclusions |
| Deployment and production facts | Target-environment deployment and migration evidence | Record separately |

## 2. When a record is required

Create or update an entry for every material change affecting one or more of:
- a Feature ID, domain boundary, business workflow, screen/page or user-facing capability;
- API, event, database, permission, branch-scope, integration or cross-domain contracts;
- security, privacy, finance, inventory, payroll, reliability or operational behavior;
- architecture, dependencies, build/deploy pipeline or shared developer tooling;
- a meaningful engineering decision, accepted/rejected alternative, risk or unresolved dependency;
- a branch/PR handoff another contributor may need to continue.

Routine typo-only edits may be grouped into one documentation-maintenance entry. Do not create an entry for every file save or tiny commit.

## 3. Required change-entry fields

Every entry must be concise but sufficient to continue work safely:

1. **Change ID:** use an existing task/feature ID when it uniquely identifies the work; otherwise use CHG-YYYYMMDD-short-slug.
2. **Summary and outcome:** what changed and why; distinguish intended outcome from achieved outcome.
3. **Affected scope:** Feature IDs, domains, workflows, screen/page/action IDs and canonical documents.
4. **Repository state:** repository, branch, base branch, baseline SHA, resulting/head SHA, PR number/link if any, and dependency PRs/branches.
5. **Authorization:** owner instruction/source, exact operations and scope, and explicit exclusions.
6. **Delivery facts:** implementation progress, owner decision, verification evidence, integration state and availability kept separate. If a taxonomy is not owner-adopted, label it proposed and use factual descriptions.
7. **Decision rationale:** context, selected option, alternatives considered/rejected, consequences and risks if changed, dependencies/constraints, evidence and next decision owner.
8. **Contract impact:** API, data/schema, events, permissions, branch scope, integrations, reports, clients and cross-domain effects. Link canonical sources; do not copy their definitions.
9. **Verification:** exact checks actually run, environment, CI workflow/run ID, tested SHA and result; checks not run and why.
10. **User/developer impact:** what became usable, what remains incomplete/disabled/blocked, compatibility notes and operational limitations.
11. **Risk and recovery:** unresolved risks and rollback/compensation/recovery plan, or why not applicable.
12. **Handoff:** next safe action, dependencies, blockers and the single owner decision needed, if any.

Never fill unknown fields with assumptions. Use Not inspected, Not applicable, Pending or Needs evidence.

## 4. Status integrity

Keep these facts independent:
- main implementation state;
- branch implementation state;
- PR review/open/closed/merged state;
- CI/test evidence for an exact SHA;
- integration against the intended base;
- owner approval;
- deployment state;
- production migration state;
- production verification and operational availability.

Do not compress them into one Done/Complete label. Use the current feature-status vocabulary in Master Specification Part 6 until an owner-approved EEP adoption and coordinated Master update. Use L0–L5 only as defined by the Master Specification. If the proposed EEP three-axis model is referenced, identify it as proposed until owner adoption. A merged change is not necessarily deployed; a deployed commit is not proof of correct production behavior; a green CI run is not owner approval.

## 5. Registry maintenance and freshness

- Append a new entry for a distinct material change; update an entry only when continuing the same coherent Change ID. Preserve prior context and link superseding entries when scope materially changes.
- Never silently rewrite history. Corrections state what changed, why, and which earlier statement is superseded.
- Record exact branch head immediately before and after an authorized commit/push. If the head changes unexpectedly, stop and reconcile before writing.
- Update the registry in the same coherent delivery as affected canonical documents and the per-mission handoff. Avoid parallel edits by multiple contributors.
- State whether each source baseline is current, historical or needs refresh. A recent timestamp is not proof of freshness.
- The latest entry is an index pointer, not a replacement for current code/PR/CI/environment inspection. Every continuation re-checks live repository state.
- Never store secrets, access tokens, credentials, unnecessary personal data or production business data.

## 6. How to find the latest work

1. Start with the branch/Feature ID/domain/screen index.
2. Open the linked Change ID entry.
3. Verify its branch head and PR state on GitHub.
4. Inspect CI evidence for the exact head SHA.
5. Compare the entry's baseline with the latest Main Reconciliation.
6. Read the per-mission handoff and canonical contracts linked by the entry.
7. Continue only within the owner's current explicit authorization.

### 6.1 Initial branch and baseline index

| Branch / scope | Latest record | Verified baseline | Freshness and limits | Canonical links |
|---|---|---|---|---|
| main — repository-wide | BASELINE-20261229 | 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec | Main ref verified at bootstrap; current implementation claims remain limited to the dated 29 Dec audit scope | [Main Reconciliation](MAIN-RECONCILIATION-v1.2.1.md), [Requirements Traceability](REQUIREMENTS-TRACEABILITY.md) |
| docs/harness-engineering-governance — governance docs | CHG-20261229-rbac-route-metadata-crosslink | 8f90a13d353c4a4e8088811c6466deee9d947ba3 | Verified branch head before this cross-catalog update; the registry record commit follows it, so re-check live HEAD before continuing. | [EEP-001](EEP-001-v1.2.md), [Harness Architecture](HARNESS-ENGINEERING-ARCHITECTURE.md), [AGENTS.md](../AGENTS.md), [Agent Handoff](AGENT-CONTEXT-HANDOFF.md) |

### 6.2 Baseline notes

### 6.3 Canonical map ownership — current documentation architecture

| Artifact | Canonical responsibility | Evidence authority / update trigger |
|---|---|---|
| `MASTER-FEATURE-CATALOG.md` | Feature inventory and capability-level status | Update when feature scope/state changes; link exact code/API/UI/test evidence |
| `REQUIREMENTS-TRACEABILITY.md` | Requirement-to-API/permission/data/screen/test/evidence links | Update when requirement coverage or acceptance evidence changes |
| `DOMAIN-RELATIONSHIP-MAP.md` | Module/domain ownership and dependency direction | Reconcile against `src/app.module.ts`, `src/domain.modules.ts` and domain services |
| `DATABASE-RELATIONSHIP-MAP.md` | Physical model relationships and constraints | Reconcile against `prisma/schema.prisma` and migration SQL; production state separately |
| `API-CONTRACT-CATALOG.md` + `openapi.json` | Route/request/response/auth contract inventory | Controller, DTO, decorators, guards and exact checked-in OpenAPI artifact |
| `RBAC-PERMISSION-MATRIX.md` | Permission semantics and role defaults/settings | `src/common/permissions.ts`, role settings, AuthGuard and service-level scope checks |
| `EVENT-CATALOG.md` | Audit action and durable event/outbox contract | AuditService, event envelope, outbox/inbox handlers and delivery operations |
| `SYSTEM-INTEGRATION-MATRIX.md` | Cross-domain/client/provider integration edges | AppModule registration plus exact API, UI, permission, test and runtime evidence |
| `DASHBOARD-SCREEN-MAP.md` | Staff web route/screen inventory | `frontend/src/App.tsx` and page components |
| `ADMIN-ACTION-CATALOG.md` | User-visible action-to-API/permission mapping | Screen components, API clients, controller decorators and negative tests |
| `MEMBER-APP-SCREEN-MAP.md` / `STAFF-APP-SCREEN-MAP.md` | Future native-client requirements, separate from current web/API availability | Member/staff audience API plus actual native-client workspace evidence |
| `END-TO-END-WORKFLOWS.md` | Cross-domain business workflow sequence and failure boundaries | Owning services, transactions, idempotency, audit, events and E2E evidence |
| `MAIN-RECONCILIATION-v1.2.1.md` | Dated audit delta against exact main SHA | Source/PR/CI/deployment evidence for that audit point |
| `EXECUTION-BACKLOG-v1.2.1.md` | Planned work and dependencies | Revalidate every task against current main/PR before execution |

Do not create another registry for any responsibility above. This table defines document ownership, not implementation status.

- The registry bootstrap records the branch head before this update to avoid a self-referential commit SHA. The new head must be read from Git after the authorized push.
- MAIN-RECONCILIATION, EXECUTION-BACKLOG and REQUIREMENTS-TRACEABILITY have a 29 December audit addendum against main 6fa1b61. Their detailed historical rows are not a complete current refresh.
- EEP-001 v1.2 and AGENTS.md v2 are proposed, not owner-adopted. Creating this registry does not adopt either.
- No separate engineering decision log is introduced: rationale belongs in the relevant change entry; durable approved architectural decisions belong in scoped ADRs.
- Existing standalone decision documents remain canonical within their stated scope. Update or link them; do not create duplicate records for the same decision.

## 7. Recorded changes

### CHG-20261229-docs-governance-registry — Establish shared development context

- **Change ID / related Feature IDs:** CHG-20261229-docs-governance-registry; no product Feature ID changed.
- **Objective and achieved outcome:** establish one cross-branch index for material changes and handoffs, and align the companion governance documents so contributors know where to find context, rationale and evidence.
- **Affected domains / workflows / screens / actions:** repository governance and developer/agent handoff only; no application domain, API, database schema, permission or user screen changed.
- **Repository / branch / base branch:** amer7422-code/arimasgym; docs/harness-engineering-governance; base main.
- **Baseline SHA / resulting head SHA:** baseline cd531f7edaf8b04ddcae7152708446a1068294de; resulting documentation commit f81368df9796fbb8a95cfc7cf635f0e6cde6bca3. The registry-entry commit itself is the next commit after this recorded head.
- **PR and dependency state:** no PR was created; no PR matching this branch was found during the check. Branch was 90 commits ahead of main and 0 behind after the documentation commit.
- **Owner authorization and exact scope:** owner authorized documentation updates, creation of a new document if needed, commits on this existing branch, and the automatic CI side effect if triggered. No new branch, PR, main change, merge, deployment, migration, database change or production-setting change was authorized.
- **Implementation progress / owner decision / verification / availability:** governance documentation committed on this branch; the new registry, EEP-001 v1.2 and AGENTS.md v2 remain proposed/unadopted; no application feature changed; no local tests or manual CI were run; documentation is present on this branch only and is not in main.
- **Canonical documents and contracts changed or linked:** AGENTS.md, README.md, EEP-001-v1.2.md, HARNESS-ENGINEERING-ARCHITECTURE.md, AGENT-CONTEXT-HANDOFF.md, MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md and this registry.
- **Decision context and selected option:** use one Development Context Registry as the cross-branch change index; keep the handoff as a per-mission continuation snapshot; retain feature/API/permission/event/workflow/traceability catalogs as their own sources of truth.
- **Alternatives considered and why rejected:** a separate engineering decision log and a second feature/status registry were rejected because they would duplicate ADRs, feature catalogs, DOC-007 and the handoff. Decision rationale is recorded in relevant change entries; durable approved architectural decisions remain in scoped ADRs.
- **Consequences / risks if changed:** removing or bypassing the registry would make cross-branch work and handoff context harder to discover; duplicating canonical feature or contract facts here would create conflicting sources.
- **Dependencies / constraints / next decision owner:** future material changes must append/update a registry entry and link canonical artifacts; owner adoption of proposed governance documents remains an explicit owner decision.
- **Tests and CI evidence:** no CI run was triggered by this branch push. The checked workflow .github/workflows/ci.yml runs on pushes to main and pull requests; no PR for this branch was found. No local checks or manual workflow runs were performed.
- **Checks not run and why:** no local tests, lint, typecheck or manually dispatched CI; the mission authorized the commit and automatic CI side effect, not manual verification.
- **What is usable now / what remains incomplete:** contributors can use the new cross-branch registry structure on this branch. Historical 89-commit branch work has not been reconstructed entry-by-entry, and feature/domain/screen pointers must be added as each relevant change is revalidated.
- **Rollback, compensation or recovery:** documentation-only change; revert the specific documentation commit(s) if the owner rejects the structure. No runtime, schema or production effects.
- **Next safe action / owner decision required:** continue the document ownership/consistency audit and populate registry entries from verified branch/feature work; re-check live branch and PR state before any continuation. No PR or merge is created by this record.

---

### CHG-20261229-historical-doc-boundaries — Clarify historical document authority

- **Change ID / related Feature IDs:** CHG-20261229-historical-doc-boundaries; no product Feature ID changed.
- **Objective and achieved outcome:** prevent dated planning and design snapshots from appearing to be current implementation truth or competing product authority.
- **Affected domains / workflows / screens / actions:** documentation governance, historical product scope, financial design reference and market comparison only; no application behavior changed.
- **Repository / branch / base branch:** amer7422-code/arimasgym; docs/harness-engineering-governance; base main.
- **Baseline SHA / resulting head SHA:** baseline 1961364a26616a7295c78610b7b066dae50f9913; resulting documentation commit 9d3761bfc26a94906ca737e3c07f0e0ce77ece39.
- **PR and dependency state:** no PR created or found for this branch at the time of the check.
- **Owner authorization and exact scope:** documentation updates and commits on this existing branch; no PR, main, merge, deployment, migration, database or production changes.
- **Implementation progress / owner decision / verification / availability:** historical-status warnings and source-of-truth clarifications committed on this branch; no product or finance policy decision made; no local tests or manual CI run; changes remain branch-only.
- **Canonical documents and contracts changed or linked:** FINANCIAL-ARCHITECTURE.md, SCOPE.md, PLAN-RECONCILIATION.md, FEATURE-MATRIX.md and README.md.
- **Decision context and selected option:** preserve historical approved decisions and research while explicitly separating their original baseline from current product scope and implementation truth.
- **Alternatives considered and why rejected:** deleting old documents was rejected because they preserve provenance; leaving stale claims unqualified was rejected because they can mislead implementers.
- **Consequences / risks if changed:** removing the notices can cause historical scope/status or financial design statements to be mistaken for current policy or implementation.
- **Dependencies / constraints / next decision owner:** future current-state claims must be reconciled against the Master Specification, exact main SHA, current canonical catalogs and approved financial decisions.
- **Tests and CI evidence:** no CI run was triggered by this branch push. The CI workflow runs on pushes to main and pull requests; no PR for this branch was found.
- **Checks not run and why:** no local checks or manual workflow run; the mission did not authorize manual verification.
- **What is usable now / what remains incomplete:** historical documents remain available with explicit freshness/authority boundaries. A full row-by-row refresh of the canonical feature/API/data/permission/workflow maps remains separate work.
- **Rollback, compensation or recovery:** documentation-only; revert the specific docs commit if rejected.
- **Next safe action / owner decision required:** continue auditing canonical catalogs and update only evidence-backed gaps; re-check branch/PR state before any new action.

---

### CHG-20261229-status-taxonomy-boundary — Reconcile current and proposed status vocabularies

- **Change ID / related Feature IDs:** CHG-20261229-status-taxonomy-boundary; no product Feature ID changed.
- **Objective and achieved outcome:** remove ambiguity between the current Master Specification Part 6 feature-status vocabulary and the proposed EEP-001 three-axis model.
- **Affected domains / workflows / screens / actions:** governance and documentation status reporting only; no application domain or runtime workflow changed.
- **Repository / branch / base branch:** amer7422-code/arimasgym; docs/harness-engineering-governance; base main.
- **Baseline SHA / resulting head SHA:** baseline dbe17a0587bfe4f2114a66f35a77381ad6392ca0; resulting documentation commit c57e272d932be1a208271503399eb89c1cd64de6.
- **PR and dependency state:** no PR created or found for this branch at the time of the check.
- **Owner authorization and exact scope:** documentation updates and commits on this existing branch only; no PR, main, merge, deployment, migration, database or production changes.
- **Implementation progress / owner decision / verification / availability:** current Part 6 labels are explicitly retained until EEP adoption and a coordinated Master update; EEP remains proposed/unadopted; no runtime changes; no local tests or manual CI run; branch-only.
- **Canonical documents and contracts changed or linked:** MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md, EEP-001-v1.2.md, AGENTS.md, HARNESS-ENGINEERING-ARCHITECTURE.md, AGENT-CONTEXT-HANDOFF.md and this registry.
- **Decision context and selected option:** retain the current Master vocabulary as canonical while EEP is unadopted; require an explicit owner adoption plus coordinated updates to the Master Specification and dependent catalogs before changing status semantics.
- **Alternatives considered and why rejected:** silently replacing Part 6 labels with EEP's proposal was rejected because EEP is not adopted; maintaining two concurrent normative vocabularies was rejected because it creates inconsistent feature reporting.
- **Consequences / risks if changed:** removing the boundary could cause contributors to mix progress, approval, completeness, availability and verification labels or to misread legacy statuses.
- **Dependencies / constraints / next decision owner:** any future EEP adoption must update Master Specification Part 2.3 and Part 6, then synchronize the feature catalog, traceability, backlog and handoff guidance.
- **Tests and CI evidence:** no CI run was triggered by this branch push. The CI workflow runs on pushes to main and pull requests; no PR for this branch was found.
- **Checks not run and why:** no local checks or manual workflow run; the mission did not authorize manual verification.
- **What is usable now / what remains incomplete:** contributors have an explicit current-vs-proposed status boundary across the governance documents. Full row-by-row refresh of feature statuses remains separate work.
- **Rollback, compensation or recovery:** documentation-only; revert the relevant docs commit if rejected.
- **Next safe action / owner decision required:** continue the canonical catalog consistency review; owner approval is required before adopting the EEP status model or changing status semantics.

---

### CHG-20261229-current-catalog-reconciliation — Reconcile current feature, domain, API and screen maps

- **Change ID / related Feature IDs:** CHG-20261229-current-catalog-reconciliation; affects F-19, F-22, F-25, F-28, F-34, F-35, F-49, F-52, F-53, SEC-RBAC-01, APP-007, INV-01, HR-PAYROLL-05, HR-LEAVES-04, HR-SHIFTS-03, SRV-01…SRV-04 and NOTIF-HUB-01.
- **Objective and achieved outcome:** reconcile key stale current-state claims against main 6fa1b61 and provide explicit ownership and current evidence pointers for feature, module, database, API, integration, screen, member-app and workflow catalogs.
- **Affected domains / workflows / screens / actions:** POS/catalog/inventory/purchasing, HR/payroll/leave/attendance, WhatsApp/notifications, services/bookings, configurable RBAC, financial periods, staff web routes, member notification/service APIs.
- **Repository / branch / base branch:** amer7422-code/arimasgym; docs/harness-engineering-governance; base main.
- **Baseline SHA / resulting head SHA:** baseline be241d1c5398622ab5124f06f28a87ff6ec0907f; the registry-record commit follows this catalog-update commit. Re-check the live branch head after the record is committed.
- **PR and dependency state:** no PR created; no PR matching this branch was found at the previous live-state check. The branch is documentation-only relative to main and must not be treated as a product merge.
- **Owner authorization and exact scope:** owner authorized documentation updates and commits on this existing branch, including automatic CI side effects if a configured trigger occurs. No new branch, PR, main change, merge, deployment, migration, database change or production-setting change.
- **Implementation progress / owner decision / verification / availability:** 10 canonical maps updated; current route inventory derived from frontend/src/App.tsx; OpenAPI counts and response-schema exceptions calculated from the exact checked-in JSON; selected feature statuses corrected only where current source/API/UI evidence exists. No product runtime behavior changed. EEP-001 and AGENTS v2 remain proposed.
- **Canonical documents and contracts changed or linked:** MASTER-FEATURE-CATALOG.md, DOMAIN-RELATIONSHIP-MAP.md, DATABASE-RELATIONSHIP-MAP.md, API-CONTRACT-CATALOG.md, SYSTEM-INTEGRATION-MATRIX.md, DASHBOARD-SCREEN-MAP.md, ADMIN-ACTION-CATALOG.md, MEMBER-APP-SCREEN-MAP.md, REQUIREMENTS-TRACEABILITY.md, END-TO-END-WORKFLOWS.md and this registry.
- **Decision context and selected option:** preserve detailed historical tables but explicitly add current-main corrections and exact evidence baselines; do not duplicate product truth into a new registry. AppModule is the complete module composition root; domain.modules.ts is only the core module grouping. OpenAPI is the checked-in route contract artifact, while controllers/DTOs/guards remain runtime authority.
- **Alternatives considered and why rejected:** wholesale replacement of historical maps was rejected because it would erase provenance and could imply full verification. A parallel current feature/screen/API registry was rejected because the existing canonical catalogs own those concerns.
- **Consequences / risks if changed:** removing freshness boundaries could cause stale PR labels, missing-module claims, or old API counts to be treated as current. Treating route/module presence as completion would overstate acceptance and production readiness.
- **Dependencies / constraints / next decision owner:** remaining row-by-row refresh of the Admin Action Catalog, RBAC negative coverage, physical database FK/trigger inventory, and exact per-feature test/deployment evidence is still required. Owner approval remains required for finance/security behavior changes.
- **Tests and CI evidence:** no local checks or manual CI were run. No CI run was triggered by this branch push; no PR exists to trigger pull_request workflows. Main CI run #2601 is cited only as prior evidence for main SHA 6fa1b61, not as validation of these documentation commits.
- **Checks not run and why:** no tests, lint, typecheck, API verification or workflow dispatch; mission scope authorizes documentation updates and commits, not manual checks.
- **What is usable now / what remains incomplete:** corrected feature rows, 47 static staff UI routes plus two dynamic route patterns, current module-family and schema-family summaries, 435-operation OpenAPI coverage, current member notification/service APIs, and current workflow families are indexed. Full action-by-action, route-by-role, FK/trigger and per-feature acceptance refresh remains incomplete.
- **Rollback, compensation or recovery:** documentation-only; revert the documentation commit(s) if the owner rejects the corrections. No runtime/schema/production effect.
- **Next safe action / owner decision required:** continue detailed action/permission/test traceability and reconcile every remaining historical feature row against exact main evidence; re-check live branch/PR state before any subsequent write. No PR or merge is created by this record.

---

### CHG-20261229-rbac-default-matrix — Complete the system-role default permission matrix

- **Change ID / related Feature IDs:** CHG-20261229-rbac-default-matrix; SEC-RBAC-01 and all permission-owning feature domains.
- **Objective and achieved outcome:** reconcile the role-default matrix with the complete code permission catalogue instead of listing only a partial subset.
- **Affected domains / workflows / screens / actions:** authentication/authorization, role administration, branch scope, all staff-facing domains.
- **Repository / branch / base branch:** amer7422-code/arimasgym; docs/harness-engineering-governance; base main.
- **Baseline SHA / resulting head SHA:** baseline e1b1b408668870b45cfb7d19dcc719bc4d5e37db; registry-record commit follows this update. Re-check live head after commit.
- **PR and dependency state:** no PR created or found for the branch at the previous live-state check.
- **Owner authorization and exact scope:** documentation-only update and commit on the existing branch; no code, PR, main, merge, deployment, migration, database or production-setting changes.
- **Implementation progress / owner decision / verification / availability:** RBAC §1 now lists all 152 codes from `src/common/permissions.ts` and code-default membership for all six system roles (OWNER 152, BRANCH_MANAGER 79, RECEPTIONIST 31, ACCOUNTANT 22, TRAINER 2, KIOSK 2). Runtime role settings/custom roles and branch/resource scope remain separately governed; no behavior changed.
- **Canonical documents and contracts changed or linked:** RBAC-PERMISSION-MATRIX.md; source evidence `src/common/permissions.ts` blob `d3ec10d8926ab51289c6a67eeffefda1df8f7bbd`, `src/auth/staff-loader.ts` blob `8b5894351f098fa3ec5c5c7ce29b5cb48d818438`, `src/auth/auth.guard.ts` blob `34aa74d6ff3c113428bd65dc9c5cc27024ff82d8`.
- **Decision context and selected option:** derive the full matrix directly from `PERMISSIONS` and `ROLE_PERMISSIONS`; mark it as code defaults only, with database overrides/custom roles and route scope explicitly separate.
- **Alternatives considered and why rejected:** retaining only the 48 listed codes was rejected because it omitted 104 code-defined permissions. Treating omitted permissions as denied for all roles was rejected because runtime settings and custom roles can alter effective permissions.
- **Consequences / risks if changed:** a partial matrix can lead to incorrect role grants, missing UI actions or accidental privilege assumptions. The generated default table must be refreshed whenever the permission catalogue or role defaults change.
- **Dependencies / constraints / next decision owner:** route × role × branch × resource negative-test coverage remains a separate security review; any permission or policy behavior change requires owner approval.
- **Tests and CI evidence:** no local tests or manual CI were run. No CI run was triggered by the branch push; no PR exists.
- **Checks not run and why:** no tests, lint, typecheck or permission drift verification; the mission authorizes documentation updates and commits, not manual checks.
- **What is usable now / what remains incomplete:** all code permission identifiers and system-role defaults are visible in one matrix. Exhaustive operation-level scope and service-level resource checks still require dedicated verification.
- **Rollback, compensation or recovery:** documentation-only; revert the RBAC matrix and registry entry if rejected.
- **Next safe action / owner decision required:** reconcile every API operation with its required permission and route scope, then link corresponding negative tests; do not change authorization behavior without separate owner approval.

---

### CHG-20261229-api-permission-metadata-review — Identify staff API permission annotation gaps

- **Change ID / related Feature IDs:** CHG-20261229-api-permission-metadata-review; SEC-RBAC-01 and all staff API feature domains.
- **Objective and achieved outcome:** expose routes whose OpenAPI staff-auth metadata has no explicit required-permission code so they can be classified against controller/service enforcement.
- **Affected domains / workflows / screens / actions:** authentication, organization, dashboard, POS recovery, notifications, HR self-service, services/bookings, subscription approvals, screen layouts and finance-related APIs.
- **Repository / branch / base branch:** amer7422-code/arimasgym; docs/harness-engineering-governance; base main.
- **Baseline SHA / resulting head SHA:** baseline 2c42fde3a5bdc1e5a8456424194465433832b9f0; registry-record commit follows this update.
- **PR and dependency state:** no PR created or found for the branch at the previous live-state check.
- **Owner authorization and exact scope:** documentation-only update and commit on the existing branch; no code, PR, main, merge, deployment, migration, database or production-setting changes.
- **Implementation progress / owner decision / verification / availability:** API catalog now records 43 of 407 staff-authenticated operations with empty `x-required-permissions`, 109 distinct OpenAPI permission codes versus 152 code-defined permissions, and 199 staff operations without an `x-branch-scope` extension. These are traceability counts, not claims of unauthorized access; each route needs classification from controller/service evidence.
- **Canonical documents and contracts changed or linked:** API-CONTRACT-CATALOG.md; source artifact `docs/openapi.json` blob `396e7d0f323c5b2208ec2f70ba45610278cf0ac6`; permission source `src/common/permissions.ts` blob `d3ec10d8926ab51289c6a67eeffefda1df8f7bbd`.
- **Decision context and selected option:** list every staff route with no explicit permission metadata as a review queue, while preserving the distinction between route annotations, authentication, service-level authorization, self-owned operations and branch scope.
- **Alternatives considered and why rejected:** treating every empty permission array as a vulnerability was rejected because self-service and service-level policy checks may be intentional. Silently assigning a permission to each route was rejected because it could change access behavior and requires owner approval.
- **Consequences / risks if changed:** ignoring these rows can leave authorization rationale undocumented; misclassifying them can either weaken security or block valid workflows.
- **Dependencies / constraints / next decision owner:** inspect each controller/service, identify self/resource ownership and route scope, then add exact negative tests and update OpenAPI metadata only where the existing approved policy requires it. Security behavior changes require owner approval.
- **Tests and CI evidence:** no tests or manual CI were run. No CI run was triggered by the branch push; no PR exists.
- **Checks not run and why:** no code-level authorization tests, lint, typecheck or API verification; the mission authorizes documentation work and commits, not manual checks.
- **What is usable now / what remains incomplete:** a concrete 43-route permission-metadata queue and 199-route scope-metadata review count are available. No route has been declared vulnerable or changed.
- **Rollback, compensation or recovery:** documentation-only; revert the API catalog and registry entry if rejected.
- **Next safe action / owner decision required:** classify the 43 routes and 199 scope-metadata cases against controller/service logic and existing tests before proposing any authorization code change.

---

### CHG-20261229-rbac-route-metadata-crosslink — Link permission semantics to API annotation review

- **Change ID / related Feature IDs:** CHG-20261229-rbac-route-metadata-crosslink; SEC-RBAC-01.
- **Objective and achieved outcome:** keep the complete system-role permission defaults in the RBAC matrix while directing operation-level metadata gaps to the API catalog's single review queue.
- **Affected domains / workflows / screens / actions:** authorization documentation and route-permission traceability only.
- **Repository / branch / base branch:** amer7422-code/arimasgym; docs/harness-engineering-governance; base main.
- **Baseline SHA / resulting head SHA:** baseline 8f90a13d353c4a4e8088811c6466deee9d947ba3; registry-record commit follows this update.
- **PR and dependency state:** no PR created or found for the branch at the previous live-state check.
- **Owner authorization and exact scope:** documentation-only update and commit on the existing branch; no code, PR, main, merge, deployment, migration, database or production-setting changes.
- **Implementation progress / owner decision / verification / availability:** API catalog now contains the 43-route permission annotation review queue; RBAC matrix links to it instead of duplicating the route list. The 152-code role-default matrix remains generated from current source. No authorization behavior changed.
- **Canonical documents and contracts changed or linked:** RBAC-PERMISSION-MATRIX.md, API-CONTRACT-CATALOG.md and this registry.
- **Decision context and selected option:** keep permission semantics/defaults in RBAC and route-specific annotation/scope evidence in API catalog; maintain one queue for missing metadata.
- **Alternatives considered and why rejected:** copying all 43 routes into RBAC was rejected because it would create two lists that can drift. Treating empty OpenAPI metadata as proof of an unprotected route was rejected because service-level and self-ownership checks may be intentional.
- **Consequences / risks if changed:** duplicate route lists could diverge; ignoring the queue could leave authorization rationale undocumented.
- **Dependencies / constraints / next decision owner:** each route in API-CONTRACT-CATALOG §1.1 must be classified against controller/service logic and negative tests before any code or permission change; security changes require owner approval.
- **Tests and CI evidence:** no local tests or manual CI were run; no CI run was triggered by this branch push; no PR exists.
- **Checks not run and why:** no permission drift check, test, lint or typecheck; documentation scope only.
- **What is usable now / what remains incomplete:** complete code-default permission matrix and single route metadata review queue are cross-linked. The route-by-route service authorization audit remains open.
- **Rollback, compensation or recovery:** documentation-only; revert the cross-reference and registry entry if rejected.
- **Next safe action / owner decision required:** continue classifying the 43 routes and scope metadata gaps; do not change access behavior without separate owner approval.

---

### CHG-20261229-staff-route-authorization-classification — Classify 43 staff routes without explicit permission metadata

- **Change ID / related Feature IDs:** CHG-20261229-staff-route-authorization-classification; SEC-RBAC-01; AUTH; HR-SHIFTS-03; HR-LEAVES-04; HR-PAYROLL-05; HR-SCREENS-06; SRV-01/SRV-02; SUB-TRANSFER-02; SUB-CANCEL-02; UI-CNT-01; APPROVALS-01; NOTIF-HUB-01; TRN-SESS-01.
- **Objective and achieved outcome:** classify all 43 staff-authenticated OpenAPI operations with empty `x-required-permissions` against current controller and service code, identify the intended self/resource/branch/service authorization model, and separate route metadata evidence from runtime test evidence.
- **Affected domains / workflows / screens / actions:** staff authentication and self-service, branch and plan discovery, dashboard and notifications, POS recovery, HR attendance/leaves/payroll/trainer workspace, services/bookings, screen layouts, subscription transfer/cancellation approvals and approval inbox.
- **Repository / branch / base branch:** amer7422-code/arimasgym; docs/harness-engineering-governance; base main.
- **Baseline SHA / resulting head SHA:** baseline `0036114e29b84a7249f59964f199d776f282e77e`; API classification commit `328f1d7f545fd781d27c2da1f33cff92aee14781`; test-registry correction commit `7c6d0b65235548a2fd9689abf0302d539db49e74`; this registry entry follows the correction commit.
- **PR and dependency state:** no PR created; no open PR for this branch found at the live-state check. Branch was 109 commits ahead and 0 behind main after the final API catalog and branch-scope count corrections.
- **Owner authorization and exact scope:** documentation updates and commits on the existing branch only. No code changes, new branch, PR, main change, merge, deployment, migration, database change or production-setting change.
- **Implementation progress / owner decision / verification / availability (separate):** all 43 routes now have source-level classifications in `docs/API-CONTRACT-CATALOG.md`. A key distinction was found: only 41 of the 43 corresponding handlers are present as `kind: 'staff'` in `src/auth/permissions.spec.ts`. `ScreenLayoutsController` and its two operations (`GET /screen-layouts`, `PUT /screen-layouts/{screen}`) are missing from both the test's `CONTROLLERS` list and `EXPECTED_ROUTE_POLICY`. Their service implementation was inspected: reads return configuration with per-screen `canManage`; writes call `assertOrganizationLevel` with the configured permission. The separate `test/screen-layouts.e2e-spec.ts` verifies read behavior and denial of writes without the required organization-level permission. This is a route-policy test-registry omission, not evidence that these routes are unprotected. Also corrected the stale OpenAPI catalog scope statement for `GET /branches/{id}/schedule`: any authenticated staff member with the branch in scope may read it, not Owner-only. No runtime code changed.
- **Canonical documents and contracts changed or linked:** `docs/API-CONTRACT-CATALOG.md`; `docs/openapi.json` (main artifact blob `396e7d0f323c5b2208ec2f70ba45610278cf0ac6`, inspected but not modified); `src/auth/permissions.spec.ts`; `src/screen-layouts/screen-layouts.controller.ts`; `src/screen-layouts/screen-layouts.service.ts`; `test/screen-layouts.e2e-spec.ts`; related Auth, Org, POS, Dashboard, Notifications, HR, Services, Approvals and Subscriptions controller/service sources.
- **Decision context and selected option:** keep route inventory, route-level scope and operation evidence in API Contract Catalog; keep permission definitions and role defaults in RBAC Permission Matrix. Distinguish controller permission metadata from actual service-level permission, branch and ownership checks. Do not mechanically add decorators or permissions to routes whose existing contract is self-service or resource-filtered.
- **Alternatives considered and why rejected:** treating all 43 empty permission arrays as vulnerabilities was rejected because source code and domain tests show intentional self-service, read-only, branch-scoped or service-enforced contracts. Adding blanket permission decorators was rejected because it would alter intended workflows such as own attendance, leave requests, trainer sessions and request withdrawal. Claiming the existing metadata test covers all 43 was rejected because its hard-coded controller registry omits ScreenLayoutsController. Duplicating the route list in RBAC was rejected because it would create two inventories that can drift.
- **Consequences / risks if changed:** removing the classification can cause maintainers to misread empty OpenAPI metadata as either a security defect or an unrestricted route. Treating `permissions.spec.ts` as complete authorization proof would overstate coverage; its current expected-route map omits two screen-layout operations. Negative runtime tests remain necessary across role × branch × resource boundaries.
- **Dependencies / constraints / next decision owner:** add `ScreenLayoutsController` and both handlers to the route-policy test registry in a separately approved code/test change. Reconcile all 199 missing `x-branch-scope` extensions (31 of the 43 permission-empty routes were in this set; 168 routes remain outside that queue), then build the route × role × branch × resource negative-test coverage map. Any change to access behavior or decorators requires separate owner approval.
- **Tests and CI evidence (exact SHA, run ID, environment):** source/test inspection only; nothing was executed. Evidence located includes `test/auth.e2e-spec.ts`, `test/branch-schedule.e2e-spec.ts`, `test/operations.e2e-spec.ts`, `test/permissions-per-branch.e2e-spec.ts`, `test/staff-shifts-attendance.e2e-spec.ts`, `test/staff-leaves.e2e-spec.ts`, `test/staff-payroll.e2e-spec.ts`, `test/notifications.e2e-spec.ts`, `test/service-bookings.e2e-spec.ts`, `test/service-links.e2e-spec.ts`, `test/screen-layouts.e2e-spec.ts`, `test/subscription-actions.e2e-spec.ts` and `src/dashboard-customization/counter-customization.service.spec.ts`. The route-policy test in `src/auth/permissions.spec.ts` was inspected, not run.
- **Checks not run and why:** no tests, lint, typecheck, API verification or manual CI workflow was run; the current authorization scope permits documentation work and commits, not manual checks. No runtime code or OpenAPI artifact was changed.
- **What is usable now / what remains incomplete:** one source-owned classification for all 43 permission-empty staff operations; corrected branch-schedule scope; and an explicit 41/43 route-policy test coverage finding. Some route families still lack a dedicated negative E2E case located during this pass; the 199-route branch-scope metadata review and complete route × role × branch × resource test map remain incomplete.
- **Rollback, compensation or recovery:** documentation-only; revert the API catalog and registry commits if rejected. No runtime/schema/production effect.
- **Next safe action / owner decision required:** after separate approval, add the two screen-layout handlers to the route-policy test registry; continue with the remaining 168 staff operations missing branch-scope metadata and reconcile negative E2E coverage. No code authorization change, PR or merge is implied.

---

### CHG-20261229-api-ui-authz-traceability — Map the 43 permission-empty staff API operations to UI, scope and tests

- **Change ID / related Feature IDs:** CHG-20261229-api-ui-authz-traceability; SEC-RBAC-01; API-001; all feature domains represented by the 43 operations.
- **Objective and achieved outcome:** connect each of the 43 staff-authenticated OpenAPI operations with empty `x-required-permissions` metadata to its current React screen/action consumer or explicitly record that no direct consumer was verified; record runtime permission, branch/resource ownership boundary and located test evidence.
- **Affected domains / workflows / screens / actions:** staff authentication, branch/package context, dashboard, POS recovery, branding, notifications, HR self-service/attendance/leaves/payroll/trainer workspace, service bookings, screen layout, subscription approvals and financial reason helpers.
- **Repository / branch / base branch:** amer7422-code/arimasgym; docs/harness-engineering-governance; base main.
- **Baseline SHA / resulting head SHA:** baseline `735536bf3c8921e5a4ba9b5f8ffb3a25e4f557c9`; resulting head is the registry-record commit following this entry.
- **PR and dependency state:** no PR created or found for this branch at the latest check; branch remains separate from main.
- **Owner authorization and exact scope:** documentation-only update and commits on the existing branch; no new branch, PR, main change, merge, deployment, migration, database or production-setting change. No code changes.
- **Implementation progress / owner decision / verification / availability (separate):** created `API-UI-AUTHORIZATION-TRACEABILITY.md` with all 43 crosswalk rows. Linked it from `API-CONTRACT-CATALOG.md`; route classification remains owned there, permission semantics/defaults remain in RBAC, and UI action definitions remain in the existing screen/action catalogs. The document identifies 41/43 current route-policy test registry coverage (the two ScreenLayoutsController handlers are omitted), 31/43 permission-empty routes without `x-branch-scope`, and 168 other staff operations remaining in the broader scope metadata queue. No access behavior was changed or certified.
- **Canonical documents and contracts changed or linked:** new `docs/API-UI-AUTHORIZATION-TRACEABILITY.md`; `docs/API-CONTRACT-CATALOG.md`; this registry. Evidence sources include frontend screen consumers and the backend controllers/services/E2E suites named in the crosswalk.
- **Decision context and selected option:** use a companion crosswalk rather than duplicating route metadata in RBAC or the Admin Action Catalog. Distinguish a direct frontend consumer from a screen-family association and from an API route whose direct UI caller was not verified.
- **Alternatives considered and why rejected:** copying the 43 route rows into RBAC was rejected because that document owns permission meanings/defaults and would create a second route inventory. Treating empty metadata as unprotected was rejected because multiple routes enforce self-ownership, branch scope or resource-level decisions in services. Treating source checks as negative E2E proof was rejected.
- **Consequences / risks if changed:** a stale or duplicated crosswalk could mislead developers about where an API is consumed and what tests prove. The route inventory remains canonical in API-CONTRACT-CATALOG; future changes should update the corresponding crosswalk row and change handoff.
- **Dependencies / constraints / next decision owner:** full 407-operation route × role × branch × resource negative-test matrix remains open. Adding ScreenLayoutsController to the route-policy metadata test registry requires a separate code/test authorization. Do not change route decorators or permission behavior without separate owner approval.
- **Tests and CI evidence (exact SHA, run ID, environment):** no tests or manual CI were run. Existing test evidence was inspected in source only; no claim that those suites pass on this branch or current main.
- **Checks not run and why:** no lint, typecheck, tests, API verification or manual workflow; current authorization permits documentation updates/commits but not manual checks.
- **What is usable now / what remains incomplete:** all 43 operations now have a UI/action/scope/test crosswalk. The matrix is not an exhaustive combinatorial test suite; dedicated negative cases remain unconfirmed for several endpoint families, and 168 other operations remain in the wider missing-scope-extension queue.
- **Rollback, compensation or recovery:** documentation-only; revert the new crosswalk, API catalog link and registry entry if rejected. No runtime or database effect.
- **Next safe action / owner decision required:** design a prioritized negative-test matrix for the 43 operations and submit a separate implementation proposal for the two missing ScreenLayoutsController route-policy registrations. No code change is authorized by this documentation update.

---

### CHG-20261229-api-branch-scope-reconciliation — Classify remaining 168 staff API operations

- **Change ID / related Feature IDs:** CHG-20261229-api-branch-scope-reconciliation; SEC-API-SCOPE-002; SEC-RBAC-01; HR-EMP-01; HR-SHIFTS-03; HR-LEAVES-04; HR-PAYROLL-05; POS-RECOVERY-01; SRV-01/SRV-02/SRV-03; INV-01; PUR-01; EXP-01; CRM-LEADS-01; SUB-PLAN-01; SUB-TRANSFER-02.
- **Objective and achieved outcome:** reconcile the 168 staff-authenticated OpenAPI operations that remain without `x-branch-scope` after the earlier 43-operation permission-empty review; classify their runtime scope from controller permission declarations and selected service-level resource checks.
- **Affected domains / workflows / screens / actions:** roles, dashboard customization, POS recovery, plans/package types, HR contracts/employees/employment/teams/shifts/attendance/leaves/payroll/reports, member photos/points/service balances, leads, staff photos/role preview, notification settings, services/bookings, subscription rules/service uses, entry settings, expenses, inventory, suppliers, purchases and stock transfers.
- **Repository / branch / base branch:** amer7422-code/arimasgym; docs/harness-engineering-governance; base main.
- **Baseline SHA / resulting head SHA:** baseline at start of this pass `fa276605c80252b177f0054da5a0f9b4b3c584ff`; new scope reconciliation document commit `6fd88d30cfef4baba696907292060989e557f166`; scope wording refinement commit `1d61fb9d0ad78ba89610a82f6754062387073069`; family-count correction commit `4b42150f2938ec544ec0a52d2c9bbf5f82ccb2dd`; API catalog link commit `cd7670875219aa4ec0fe8f1b69937bf27195e474`; UI/action traceability update commit `94ddb4a6d1ec8568bd5cdce320c4581144718355`; this registry entry follows those commits.
- **PR and dependency state:** no PR created; no open PR for this branch found at the live-state check. Branch was 121 commits ahead and 0 behind main before this registry update.
- **Owner authorization and exact scope:** documentation updates and commits on the existing branch only. No new branch, PR, main change, merge, deployment, migration, database change, production setting, application code, test code, permission decorator, guard or OpenAPI artifact modification.
- **Implementation progress / owner decision / verification / availability (separate):** OpenAPI baseline contains 407 staff-authenticated operations; 208 have `x-branch-scope`, 199 do not. Of the 199, 31 were among the previously reviewed 43 permission-empty operations; the remaining 168 are now source-classified. All 168 have non-empty `x-required-permissions` metadata. The review maps controller-level/method-level `@RequirePermission` declarations to branch, organization or mixed/resource-derived scope and inspects selected service checks for OWNER-only exceptions, HR placement coverage, direct-resource boundaries, expenses/purchases/products, bookings and stock-transfer source/destination branches. The source-level classification queue is closed; the actual OpenAPI extension remains absent on these 199 operations.
- **Canonical documents and contracts changed or linked:** new `docs/API-BRANCH-SCOPE-RECONCILIATION.md`; `docs/API-CONTRACT-CATALOG.md` §1.2; `docs/API-UI-AUTHORIZATION-TRACEABILITY.md` §5; `docs/openapi.json` (main baseline, inspected only); source controllers/services and test suites listed in the reconciliation document.
- **Decision context and selected option:** keep the full route inventory in API Contract Catalog, keep the 43-route UI/action crosswalk in API-UI-AUTHORIZATION-TRACEABILITY, and keep the 168-route scope findings in the new reconciliation document. Distinguish branch, organization and mixed/resource-derived scope. Record stricter service-layer OWNER-only rules rather than treating the controller decorator as the whole effective contract.
- **Alternatives considered and why rejected:** treating missing `x-branch-scope` as missing authorization was rejected because all 168 operations have permission codes and controller permission declarations, with selected service checks confirming further scope enforcement. Duplicating all 168 route rows in API Contract Catalog was rejected because it already owns the complete route inventory; the new document owns only the reconciliation result for this subset. Adding metadata to the generated OpenAPI artifact without reviewing its generation source was rejected.
- **Consequences / risks if changed:** if maintainers conflate OpenAPI metadata absence with runtime authorization absence, they may introduce redundant decorators or break intended mixed/global resource behavior. If maintainers document only `scope: mixed` without service rules, OWNER-only operations and branch-owned resource constraints may be misrepresented.
- **Dependencies / constraints / next decision owner:** exhaustive per-operation service call-chain proof remains open; so does the negative-test coverage matrix across role × branch × resource. Scope-extension generation/annotation needs a separate design review to determine the canonical source (decorator metadata, explicit API metadata or generator mapping). The 41/43 route-policy registry coverage issue for ScreenLayoutsController remains a separate code/test proposal.
- **Tests and CI evidence (exact SHA, run ID, environment):** source and test inspection only. Located suites include roles, HR shifts/attendance/leaves/payroll/screens/teams, leads, notifications, expenses, purchasing, catalog, entry settings, services, service bookings, service links and plan branch prices. No test or CI workflow was run.
- **Checks not run and why:** no test, lint, typecheck, OpenAPI generation, CI workflow or runtime request was executed; the authorization for this pass covers documentation and commits only.
- **What is usable now / what remains incomplete:** all 168 remaining routes have source-level scope classifications and are linked from the API catalog and 43-route UI/action crosswalk. The full 199-operation OpenAPI metadata gap remains; exhaustive service-call-chain proof and route × role × branch × resource negative-test evidence remain incomplete.
- **Rollback, compensation or recovery:** documentation-only; revert the scope reconciliation document and its links/registry entry if rejected. No runtime, schema or production effect.
- **Next safe action / owner decision required:** build the negative-test coverage matrix for the 168 operations, prioritize financial/stock/purchasing and HR payroll/placements, and prepare a separate proposal for OpenAPI scope-extension generation. No code/test implementation, merge or PR is implied.

---

### CHG-20261229-api-negative-test-coverage-matrix — Design negative-test coverage for 168 staff operations

- **Change ID / related Feature IDs:** CHG-20261229-api-negative-test-coverage-matrix; SEC-API-TEST-MATRIX-003; SEC-API-SCOPE-002; SEC-RBAC-01; HR-EMP-01; HR-SHIFTS-03; HR-LEAVES-04; HR-PAYROLL-05; POS-RECOVERY-01; SRV-01/SRV-02/SRV-03; INV-01; PUR-01; EXP-01; CRM-LEADS-01; SUB-PLAN-01; SUB-TRANSFER-02.
- **Objective and achieved outcome:** convert the 168-operation branch-scope source classification into a minimum negative-test design, grouped by controller/behavior family, with role/permission, branch, resource owner, workflow state, separation-of-duties, source/destination and idempotency scenarios.
- **Affected domains / workflows / screens / actions:** role administration, POS recovery, plans/package types, HR contracts/employees/employment/teams/shifts/attendance/leaves/payroll/reports, member photos/points/services, leads, staff photos/role preview, notification settings, service settings/categories/services/bookings, subscription service use, entry settings, expenses, inventory, suppliers, purchases and stock transfers.
- **Repository / branch / base branch:** amer7422-code/arimasgym; docs/harness-engineering-governance; base main.
- **Baseline SHA / resulting head SHA:** baseline for matrix design `b2c57d855ccb94eb7939f18e3fc24f912f1c9032`; matrix document commit `d44676cbe690ed3392a36fcf80550d39c88a6acf`; scope reconciliation link commit `269d88faeff6f0d788c16cb4cd95505ab49a1e99`; API catalog link commit `93c2acfdff43bfabf511a47e24e0ebc0893a1474`; UI/action traceability link commit `4109ab23c148df4334df1d6b6782f9e990a7de68`; this registry entry follows these documentation commits. The scope metadata status wording was also aligned in the intervening commit `b2c57d855ccb94eb7939f18e3fc24f912f1c9032`.
- **PR and dependency state:** no PR created; no open PR for this branch found at the live-state check. Branch was 130 commits ahead and 0 behind main before this registry update.
- **Owner authorization and exact scope:** documentation design, cross-links and commits on the existing branch only. No new branch, PR, main change, merge, deployment, migration, database change, production setting, application code, test code, permission decorator, guard or OpenAPI artifact modification.
- **Implementation progress / owner decision / verification / availability (separate):** the matrix contains 29 controller/behavior families whose operation counts sum to 168. It defines the minimum negative scenarios for role/permission, branch, resource ownership, self/other user, workflow state, separation of duties, organization/mixed scope, source/destination and idempotency. It maps located test evidence and labels exact coverage gaps; it does not claim that every operation already has a dedicated negative assertion. Priority order is P0 for role administration, payroll, expenses, purchasing, inventory, stock transfers and high-impact service/subscription boundaries; P1 for core HR/member/lead/service/POS; P2 for lower-risk configuration/read routes.
- **Canonical documents and contracts changed or linked:** new `docs/API-NEGATIVE-TEST-COVERAGE-MATRIX.md`; `docs/API-BRANCH-SCOPE-RECONCILIATION.md` §6; `docs/API-CONTRACT-CATALOG.md` §1.2; `docs/API-UI-AUTHORIZATION-TRACEABILITY.md` §5; `docs/DEVELOPMENT-CONTEXT-REGISTRY.md`.
- **Decision context and selected option:** group routes by shared controller and enforcement behavior rather than generate a full Cartesian product of every role × branch × resource combination. Require each test to prove an allowed control case as well as denial, assert exact status, and verify that denied requests leave no business/financial/stock/audit side effects.
- **Alternatives considered and why rejected:** generating a theoretical role × branch × resource Cartesian product was rejected because it would create large redundant test suites without proportional assurance. Marking an entire feature family “covered” because one E2E file exists was rejected; the matrix separates located family evidence from exact-operation gaps. Running tests during this design-only pass was rejected because no test execution was authorized.
- **Consequences / risks if changed:** reducing the matrix to permission-only checks would miss direct-ID resource leaks, wrong-branch access, self-approval, invalid state transitions and source/destination transfer boundaries. Treating existing test files as proof of every operation would overstate assurance.
- **Dependencies / constraints / next decision owner:** exact operation-to-test-case/describe-block mapping remains open. P0 gaps should be converted into a small ordered test-only implementation proposal. Any test implementation, authorization behavior change or CI execution requires separate owner approval.
- **Tests and CI evidence (exact SHA, run ID, environment):** design and source/test inspection only. No tests, lint, typecheck, OpenAPI generation or CI workflow were run. Evidence correction commit `2c2bad5e7698af8c6343678cb446c1cba82a5d86` updates the matrix after confirming `test/employee-contracts.e2e-spec.ts`, `test/hr-employees.e2e-spec.ts`, `test/employment-history.e2e-spec.ts` and `test/notification-settings.e2e-spec.ts`; it records that payroll cross-branch negative coverage was not located.
- **Checks not run and why:** no test code or application code was changed; this authorization covers documentation design and commits only.
- **What is usable now / what remains incomplete:** a 29-family negative-test design covering all 168 operations, linked from the scope reconciliation, API catalog and 43-route UI/action traceability. Test implementation, exact route-to-test mapping, execution, CI evidence and the 43-route negative-test gaps remain incomplete.
- **Rollback, compensation or recovery:** documentation-only; revert the matrix and cross-links/registry entry if rejected. No runtime or database effect.
- **Next safe action / owner decision required:** prepare a test-only implementation proposal for P0 gaps, starting with role administration, payroll, expenses, purchasing, inventory and stock transfers. Do not implement tests or authorization changes until separately approved.

---

### CHG-20261229-p0-authorization-negative-test-plan — Refine P0 test proposal and canonical ownership

- **Change ID / related Feature IDs:** CHG-20261229-p0-authorization-negative-test-plan; SEC-API-TEST-MATRIX-003; SEC-API-TEST-P0-004; SEC-API-SCOPE-002; SEC-RBAC-01; EXP-01; PUR-01; INV-01; HR-PAYROLL-05; POS-RECOVERY-01; SRV-01/SRV-02/SRV-03; SUB-TRANSFER-02.
- **Objective and achieved outcome:** prepare an ordered, source-grounded P0 negative-test implementation proposal from the 29-family matrix; consolidate overlapping proposal drafts and identify one canonical plan.
- **Affected domains / workflows / screens / actions:** roles/RBAC, payroll, expenses, purchasing/payment, inventory cost/count, stock transfers, service-use reversal, trainer-session reversal, POS manager recovery, subscription entitlements and booking payment/refund.
- **Repository / branch / base branch:** amer7422-code/arimasgym; docs/harness-engineering-governance; base main.
- **Baseline and resulting commits:** baseline at proposal review `2e6420d1bb38e9a983cfdd9a6960d7fcf87e8c46`; canonical proposal source `API-NEGATIVE-TEST-P0-IMPLEMENTATION-PROPOSAL.md` was added in commit `2e6420d1bb38e9a983cfdd9a6960d7fcf87e8c46`; duplicate proposal redirect commit `2d764869573c09cb792655bb6f54a24cdb39ceec`; matrix canonical-link commit `5fe0346044249985c40f5a15ff13aea11d638eba`; reversal/inventory evidence correction commit `2e3611b1f03c1bb865e054ba6ce5744b2d64f37b`; P0 proposal correction commit `b92514c57ee6e6c187e3af0b5fe4b8e811532fb1`; scope handoff update commit `086d4cca9a6d780f4eaf2412c8ad40fcfb3976f1`; this registry entry follows these commits.
- **PR and dependency state:** no PR created; no open PR for this branch found at the live-state check. Branch was 142 commits ahead and 0 behind main before this registry update.
- **Owner authorization and exact scope:** documentation-only review, creation, consolidation and commits on the existing branch. No test files, application code, permissions, decorators, guards, services, OpenAPI artifact, DB, migrations, PR, main, deployment or production settings were changed.
- **Implementation progress / owner decision / verification / availability (separate):** the 29-family matrix covers 168 operations and records family-level evidence and known gaps. The canonical P0 proposal identifies observed source protections, distinguishes them from runtime test proof, and defines two small test-only proposals: A (roles, payroll, expenses, purchase payment) and B (inventory, stock transfers, service reversals, POS recovery). Evidence corrections confirm existing service-use and trainer-session duplicate-reversal tests, identify wrong-branch direct-ID reversal as the remaining gap, include the existing inventory E2E suite, and add the exact POS manager-recovery route/status (422 for persisted-attempt branch mismatch). It explicitly avoids duplicating stock-transfer assertions already present and corrects the interpretation of the expense test's “wrong branch” reason string. The broader `API-NEGATIVE-TEST-IMPLEMENTATION-PROPOSAL.md` is now a historical redirect and must not be treated as a second backlog.
- **Canonical documents changed or linked:** `docs/API-NEGATIVE-TEST-COVERAGE-MATRIX.md`; canonical `docs/API-NEGATIVE-TEST-P0-IMPLEMENTATION-PROPOSAL.md`; historical redirect `docs/API-NEGATIVE-TEST-IMPLEMENTATION-PROPOSAL.md`; this registry entry.
- **Decision context and selected option:** retain one detailed P0 plan with exact missing assertions and expected denial/invariant; mark the overlapping general packet plan as superseded. Split implementation into two test-only proposals to keep changes reviewable and avoid duplicate stock-transfer coverage.
- **Alternatives considered and why rejected:** retaining two active P0 backlogs was rejected because it would create duplicate ownership and conflicting acceptance criteria. Broadly adding tests for already-covered stock-transfer behavior was rejected; only uncovered source/destination boundaries should be added. Combining test and runtime fixes was rejected because a failing test must first be reported and reviewed separately.
- **Consequences / risks if changed:** if source-level protections are presented as runtime proof, authorization assurance will be overstated. If the two proposal documents are both treated as active, test work may duplicate fixtures/assertions or diverge in scope.
- **Dependencies / constraints / next decision owner:** owner must explicitly authorize Proposal A or Proposal B as test-only implementation. Test execution and CI require separate approval. A second reviewer is recommended for financial and stock-related test changes under the high-risk review policy. Any runtime fix, PR, merge, migration or deployment requires separate approval.
- **Tests and CI evidence (exact SHA, run ID, environment):** inspected test sources and describe/it blocks in roles, payroll, expenses, purchasing, inventory, POS recovery, services, service links, subscription actions, bookings and trainer sessions. No tests were executed and no CI run was requested. The P0 proposal and scope handoff were reconciled through commit `086d4cca9a6d780f4eaf2412c8ad40fcfb3976f1`.
- **Checks not run and why:** no tests, lint, typecheck, CI, OpenAPI generation or runtime calls were run; this was a documentation-only proposal pass and execution is not authorized.
- **What is usable now / what remains incomplete:** one canonical P0 implementation plan is ready for owner decision. Test code, test execution, CI evidence, exact full 168-operation test-case linkage and the earlier 43-route negative-test gap remain open.
- **Rollback, compensation or recovery:** documentation-only; revert the canonical proposal link, redirect and registry entry if rejected. No runtime or data effect.
- **Next safe action / owner decision required:** approve Proposal A or Proposal B for test-only implementation, and separately approve targeted test/CI execution. No test code or runtime change is authorized by this proposal.

---

### CHG-20261229-pos-recovery-evidence-reconciliation — Correct P0 test scope from existing E2E evidence

- **Change ID / related Feature IDs:** CHG-20261229-pos-recovery-evidence-reconciliation; SEC-API-TEST-MATRIX-003; SEC-API-TEST-P0-004; SEC-API-SCOPE-002; POS-RECOVERY-01; INV-01; PUR-01; HR-PAYROLL-05; EXP-01.
- **Objective and achieved outcome:** reconcile the P0 negative-test plan and API/UI traceability with the exact existing POS manager-recovery E2E evidence, preventing duplicate test work and correcting the route-level coverage claim.
- **Affected domains / workflows / screens / actions:** POS cashier self-recovery; POS manager recovery for another cashier; P0 test proposal B; branch-scope reconciliation; API/UI action traceability.
- **Repository / branch / base branch:** amer7422-code/arimasgym; docs/harness-engineering-governance; base main.
- **Baseline SHA / resulting head SHA:** baseline before this documentation correction `086d4cca9a6d780f4eaf2412c8ad40fcfb3976f1`; matrix evidence correction `8fc8b077704b1a44be0958e32522594caa73289e`; canonical P0 proposal correction `4b1d82c26bdbe51997cae37365dd56f013c67e08`; API scope evidence correction `273340aaf119d55e4806f688832da86b1996be20`; API/UI traceability correction `dc69c3efdd6a6296a8b85c2694efaf0209a5edac`; this registry entry follows these commits.
- **PR and dependency state:** no PR created; no open PR for this branch found at the live-state check. Branch was 147 commits ahead and 0 behind main before this registry update.
- **Owner authorization and exact scope:** documentation-only source/test evidence reconciliation and commits on the existing branch. No test files, application code, permissions, guards, services, OpenAPI artifact, DB, migrations, PR, main, deployment or production settings were changed.
- **Implementation progress / owner decision / verification / availability (separate):** inspected `test/pos-sale-attempts.e2e-spec.ts`. Its manager-recovery case verifies denial without `pos.cancel`, denial for a manager from another branch, `422` when the supplied branch does not match the persisted attempt, successful same-branch manager resolution of another cashier's attempt, and the sold/unsold resolution invariants. The POS manager-recovery operation is therefore already covered and was removed from the new P0 implementation gap list. The cashier-own route remains separately traced. Existing trainer-session E2E evidence was also confirmed to cover unauthorized receptionist/trainer reversal, valid manager reversal, reason validation, duplicate reversal and closed-subscription state; the remaining proposed gap is wrong-branch direct-ID reversal.
- **Canonical documents changed or linked:** `docs/API-NEGATIVE-TEST-COVERAGE-MATRIX.md` (POS family row and P1 queue); `docs/API-NEGATIVE-TEST-P0-IMPLEMENTATION-PROPOSAL.md` (POS manager recovery excluded from new work); `docs/API-BRANCH-SCOPE-RECONCILIATION.md` (source/test evidence); `docs/API-UI-AUTHORIZATION-TRACEABILITY.md` (separate cashier-own and manager recovery route rows); this registry entry.
- **Decision context and selected option:** retain POS manager recovery as a protected P0 behavior with existing E2E regression evidence, but do not schedule duplicate tests. Keep the separate route for cashier self-recovery distinct from manager recovery. Retain only the genuinely missing trainer-session wrong-branch direct-ID assertion in the P0 plan.
- **Alternatives considered and why rejected:** adding another POS manager recovery E2E was rejected because the dedicated existing suite already covers the route's role, branch, cross-cashier and replay boundaries. Treating the generic `test/pos.e2e-spec.ts` suite as the evidence was rejected because the specific test is in `test/pos-sale-attempts.e2e-spec.ts`.
- **Consequences / risks if changed:** failing to remove the duplicate POS test would waste effort and risk conflicting fixture assertions; failing to distinguish the cashier-own route from manager recovery would leave the API/UI traceability incomplete.
- **Dependencies / constraints / next decision owner:** Proposal A and the remaining Proposal B tests still require explicit owner authorization before test-file edits. Test execution and CI require separate approval. Financial and inventory test changes warrant a second reviewer under the high-risk review policy.
- **Tests and CI evidence (exact SHA, run ID, environment):** source and existing E2E assertions inspected only. No tests were executed and no CI run was requested.
- **Checks not run and why:** no tests, lint, typecheck, CI or OpenAPI generation were run; this was documentation-only evidence reconciliation.
- **What is usable now / what remains incomplete:** the P0 proposal no longer schedules duplicate POS manager-recovery tests; the API/UI trace distinguishes the cashier-own and manager routes. Wrong-branch direct-ID tests for payroll, expenses, service reversals and trainer-session reversal, the purchase payment permission bundle, and inventory cost/count boundaries remain proposed. Implementation and execution remain unauthorized.
- **Rollback, compensation or recovery:** documentation-only; revert the matrix/proposal/scope/trace updates and this registry entry if rejected. No runtime or data effect.
- **Next safe action / owner decision required:** owner to authorize Proposal A or Proposal B as a specific test-only implementation scope. No test code or test execution is authorized by this documentation correction.

---

## 7. Change-entry template

Copy for each new material change and update the branch/feature index to point to the newest entry.

### CHG-YYYYMMDD-short-slug — [short outcome]

- Change ID / related Feature IDs:
- Objective and achieved outcome:
- Affected domains / workflows / screens / actions:
- Repository / branch / base branch:
- Baseline SHA / resulting head SHA:
- PR and dependency state:
- Owner authorization and exact scope:
- Implementation progress / owner decision / verification / availability (separate):
- Canonical documents and contracts changed or linked:
- Decision context and selected option:
- Alternatives considered and why rejected:
- Consequences / risks if changed:
- Dependencies / constraints / next decision owner:
- Tests and CI evidence (exact SHA, run ID, environment):
- Checks not run and why:
- What is usable now / what remains incomplete:
- Rollback, compensation or recovery:
- Next safe action / owner decision required:

## 8. Relationship to companion documents

- AGENTS.md defines the operating requirement to maintain this registry and its handoffs.
- EEP-001 clauses 21, 36 and 39 cover documentation continuity, delivery reporting and requirement traceability; they link here without creating another requirements matrix.
- HARNESS-ENGINEERING-ARCHITECTURE.md defines mission context and evidence assembly; this registry persists cross-branch change pointers.
- AGENT-CONTEXT-HANDOFF.md captures continuation state for one mission and references the matching registry entry.
- The Master Specification and domain catalogs remain authoritative for product rules and domain facts.
- This is a proposed governance artifact until owner adoption; it grants no permissions and does not claim runtime automation.
