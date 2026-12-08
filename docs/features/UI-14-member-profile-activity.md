# UI-14 — Member Profile Activity Timeline

**Status:** Implemented on a stacked feature branch; CI and review pending.  
**Depends on:** UI-13 dashboard overview branch.  
**Target:** React member profile in `/admin-v2/`.

## Existing-system audit

The member profile already reads the canonical member record, subscriptions, payments, and account statement. The backend already exposes the append-only `GET /audit-logs` endpoint with `audit.read` authorization and branch filtering. This phase reuses those existing contracts; it does not add a second member history store.

## Scope

- Add a read-only activity timeline to the selected member profile.
- Query only `entity=member`, the selected member ID, the active branch, and the first 10 newest records.
- Display safe event metadata: localized action label, timestamp, actor roles and actor user ID.
- Show the timeline only when the current branch grants `audit.read`.
- Do not request audit data for users without `audit.read`.
- Handle loading, empty, error, and explicit retry states.
- Reset timeline state when member or branch context changes.

## Security and data rules

- Backend remains authoritative for `audit.read` and branch scope.
- No client-side broad audit query and no attempt to read all branches.
- Do not display arbitrary audit payload JSON in the member profile.
- No mutation, new endpoint, schema change, migration, financial write, or change to audit immutability.
- Member profile and legacy `/admin/` behavior remain intact.

## Acceptance

- [ ] Authorized user receives only the selected member's activity query scoped to active branch.
- [ ] User without `audit.read` sees no timeline and triggers no `/audit-logs` request.
- [ ] Empty and failed requests have clear states and retry.
- [ ] Member and branch changes cannot leak prior profile activity.
- [ ] Frontend typecheck, unit tests, production build, lint, backend checks and Playwright suite pass.
- [ ] No changes to backend routes, Prisma schema, migrations, or legacy UI.

## Files

- `frontend/src/features/members/MemberActivityTimeline.tsx`
- `frontend/src/features/members/MembersPage.tsx`
- `test/ui/member-profile-activity.spec.cjs`
