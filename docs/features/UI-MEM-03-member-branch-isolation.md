# UI-MEM-03 — Member Workspace Branch-Isolation Regression

**Status:** Regression coverage added; exact-head CI status is tracked by the pull request checks.  
**Domain:** Members  
**Surface:** React Members workspace  
**Scope:** Browser-level verification only; no runtime or API change.

## Risk

The member list and selected member profile are branch-scoped. A request started under one branch may complete after an OWNER switches branches. That response must not replace the current branch's data.

## Existing implementation behavior

`MembersPage` tracks the active branch and request versions for both list and profile requests. Branch changes invalidate outstanding requests, clear the selected profile, and reload page one for the newly selected branch. The UI does not attempt to authorize branch access; backend scope remains authoritative.

## Acceptance test

- Start loading the member list for branch one and deliberately delay its response.
- Switch to branch two while the first response is still pending.
- Confirm the branch-two member list is rendered.
- Release the delayed branch-one response and allow the fulfilled response to pass through the page.
- Confirm the old member is never rendered and the branch-two list remains visible.

## Boundaries

- No API, DTO, OpenAPI, permission, database, migration, finance or subscription lifecycle changes.
- This document covers UI-MEM-03 branch-isolation regression coverage only. The consolidated PR also delivers the separately scoped UI-MEM-04 member-profile deep-link behavior; see the UI-MEM-04 feature specification and acceptance tests for that contract.
- No production deployment.

## Validation

The pull request checks must pass on the exact current head before this regression is considered validated. This test is additive to existing member CRUD, profile, subscription, payment, transfer and statement browser coverage.
