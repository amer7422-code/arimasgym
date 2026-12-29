# ARIMAS GYM — Agent Context and Change Handoff

**Document ID:** ENG-HANDOFF-001  
**Purpose:** Preserve verified engineering context between people, agents and sessions.  
**Authority:** The owner's latest explicit instruction and owner-approved decisions take precedence. The Master Specification owns product and architecture rules; `AGENTS.md` (v2 proposed) owns mission-level operating permissions; `docs/EEP-001-v1.2.md` (proposed) owns engineering method and acceptance once adopted; `docs/HARNESS-ENGINEERING-ARCHITECTURE.md` describes the harness lifecycle. This handoff template records context and evidence only; it never grants authority or changes a canonical rule.

## 1. Required handoff record

Copy this template into the relevant PR or task record. Do not create a PR solely to publish a handoff unless separately authorized.

### Mission
- **Mission ID:**
- **Title / objective:**
- **Mode:** READ-ONLY / DOCUMENTATION / IMPLEMENTATION / REVIEW
- **Owner authorization:** quote or link the exact instruction and define its scope.
- **Repository / branch:**
- **Baseline SHA:**
- **Current head SHA:**

### Scope and state
- **In scope:**
- **Out of scope:**
- **Files/resources inspected:**
- **Files changed:**
- **Domains / contracts / permissions affected:**
- **Dependencies and related PRs:**

### Decisions and rationale
For each material decision:
- **Decision:**
- **Status:** OWNER-APPROVED / EXISTING POLICY / PROPOSAL / UNRESOLVED
- **Reason and evidence:**
- **Alternatives considered:**
- **Risks / consequences if changed:**
- **Dependencies / constraints:**
- **Who must decide next:**

### Verification
- **Checks actually run:** exact command or workflow and environment.
- **Evidence:** run ID, exact SHA, result and counts where available.
- **Not run:** what was not checked and why.
- **Known gaps / flaky behavior:**
- **Security, permission, branch-scope and data-integrity evidence:**

### Delivery state
- **Completed and verified:**
- **Completed but not verified:**
- **Proposed, not implemented:**
- **Blocked / awaiting owner decision:**
- **Not attempted:**
- **Next safe action:**
- **Separate approval required for next action:**

## 2. Change communication minimum

Every material change must explain:
1. What changed and where.
2. Why the change was selected.
3. Which alternatives were considered and rejected.
4. What became available to users/developers.
5. What remains incomplete or disabled.
6. Compatibility, dependencies and migration implications.
7. Tests and evidence, including what was not tested.
8. Risks, rollback/recovery and operational support.
9. Exact branch and commit/PR state.

Do not describe a design or documentation proposal as implemented product behavior. Do not describe code as verified without evidence on its exact head SHA.

## 3. Continuation protocol

The next contributor must:
1. Read the latest owner instruction and `AGENTS.md`.
2. Inspect the current repository/branch/PR state and exact head SHA.
3. Read the latest handoff and canonical documents.
4. Confirm whether the handoff still matches the current head.
5. Re-check any stale or unverified claim before relying on it.
6. Continue only within the original authorization; obtain a new grant for a different operation or scope.

## 4. Stop and escalation conditions

Stop before action when:
- the requested scope is ambiguous or conflicts with owner policy;
- the current branch/head differs from the reviewed baseline;
- a change affects money, identity, access, security, privacy, production data or another reserved area without explicit approval;
- a test would access production or incur a charge;
- a proposed repair would weaken a control or change acceptance criteria;
- evidence is insufficient to support a safety or completion claim.

State the evidence, consequence and single decision needed from the owner. A handoff never grants merge, deploy, migration or production authority.


## 5. EEP-001 delivery alignment

For material work, map the handoff to the applicable EEP-001 clauses: requirements traceability (39), business invariants and transaction/concurrency/recovery (40), integration and feature lifecycle (41), data/privacy (42), operational readiness/capacity/cost (43), and the delivery report/Definition of Done (35–36). Mark a clause not applicable only with a short reason. EEP-001 v1.2 remains proposed pending clause-by-clause reconciliation with the original v1.1 source and owner adoption. Clause 41 also requires progressive-delivery status, Essential/Optional dependencies, truthful Available/Coming Soon/Integration Pending/Unavailable presentation, and evidence that unavailable operations cannot be invoked.
## 6. Status dimensions, document ownership and source freshness

Do not use one status field to imply approval, implementation, verification and availability. Record these independently:

- **Engineering progress:** PLANNED / DESIGNED / IMPLEMENTED / INTEGRATED / VERIFIED.
- **Owner decision:** PROPOSED / OWNER-APPROVED.
- **Availability:** ENABLED / DISABLED / BLOCKED / NOT APPLICABLE.
- **Completeness indicators:** MISSING / PARTIAL, where useful; these are not lifecycle stages.

Each handoff must name the canonical owner document(s) changed and dependent documents synchronized; do not create a parallel registry. Every statement about current implementation must identify the inspected repository, branch and exact SHA. Distinguish main truth, branch state, PR state, CI evidence, deployment state and production verification. Historical documents and PR statuses must be labelled with their date/baseline and rechecked before use. A newer document date alone is not evidence of freshness.

## 7. Explicit verification boundary

EEP acceptance criteria describe evidence required; they do not authorize execution. Local lint, formatting, type checks, tests and manually dispatched workflows require the owner's explicit authorization under AGENTS.md. A push-triggered CI run also requires explicit authorization for the commit/push and its CI side effect. Report exact SHA and workflow/run evidence; otherwise mark verification pending.
