# UI-MEM-03 — Member Workspace Branch-Isolation Regression

**Status:** Regression coverage added; CI pending.  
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
- Release the delayed branch-one response.
- Confirm the old member is never rendered and the branch-two list remains visible.

## Boundaries

- No API, DTO, OpenAPI, permission, database, migration, finance or subscription lifecycle changes.
- No new member profile deep-link contract; that work remains deferred until the shared member-ID route contract is approved.
- No production deployment.

## Validation

CI must pass on the exact PR head. This test is additive to existing member CRUD, profile, subscription, payment, transfer and statement browser coverage.
