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

Do not compress them into one Done/Complete label. Use L0–L5 only as defined by the Master Specification. If the proposed EEP three-axis model is referenced, identify it as proposed until owner adoption. A merged change is not necessarily deployed; a deployed commit is not proof of correct production behavior; a green CI run is not owner approval.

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
| docs/harness-engineering-governance — governance docs | BASELINE-20261229-DOCS | cd531f7edaf8b04ddcae7152708446a1068294de | Pre-registry branch snapshot; compare showed 89 commits ahead of main and 0 behind. This is not the resulting head of the registry update. | [EEP-001](EEP-001-v1.2.md), [Harness Architecture](HARNESS-ENGINEERING-ARCHITECTURE.md), [AGENTS.md](../AGENTS.md), [Agent Handoff](AGENT-CONTEXT-HANDOFF.md) |

### 6.2 Baseline notes

- The registry bootstrap records the branch head before this update to avoid a self-referential commit SHA. The new head must be read from Git after the authorized push.
- MAIN-RECONCILIATION, EXECUTION-BACKLOG and REQUIREMENTS-TRACEABILITY have a 29 December audit addendum against main 6fa1b61. Their detailed historical rows are not a complete current refresh.
- EEP-001 v1.2 and AGENTS.md v2 are proposed, not owner-adopted. Creating this registry does not adopt either.
- No separate engineering decision log is introduced: rationale belongs in the relevant change entry; durable approved architectural decisions belong in scoped ADRs.
- Existing standalone decision documents remain canonical within their stated scope. Update or link them; do not create duplicate records for the same decision.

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
