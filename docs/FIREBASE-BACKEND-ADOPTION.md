# Firebase backend adoption — ARIMAS GYM

**Status:** Approved direction from owner; implementation and production cutover not yet performed.
**Firebase project ID:** `arimasgym`
**Firebase Web App ID:** `1:1025143007691:web:05b808027b287c87cb6e4e`

## Owner requirements

- Use the existing Firebase project and Web App.
- Use Firebase Authentication with Email/Password and Google Sign-In.
- Use Cloud Firestore as the Firebase application database.
- Apply the Firebase agent skills for all Firebase-related engineering work. Codex setup command:
  `npx skills add firebase/agent-skills --agent=codex`

## Current-state constraints discovered in the repository

The current production application is not Firebase-based:

- The React admin authenticates against NestJS `/auth/staff/login` and stores the API's access/refresh token pair.
- NestJS verifies its own JWTs and derives staff roles, permissions, and branch scope from PostgreSQL.
- Prisma/PostgreSQL currently owns users, staff assignments, branches, members, subscriptions, payments, cash sessions, the double-entry ledger, idempotency records, audit logs, and transactional outbox.
- Production Render configuration currently requires `DATABASE_URL` and `JWT_ACCESS_SECRET`.
- No Firebase configuration, Firestore rules, or Firebase SDK dependency currently exists on `main`.

A direct replacement of PostgreSQL with Firestore is therefore a data and transaction architecture migration, not a front-end login toggle.

## Target integration boundary

1. Firebase Authentication becomes the identity provider for staff and member sign-in.
2. Email/Password and Google Sign-In are enabled for the existing Firebase project. Google sign-in must use the Firebase Auth SDK's supported OAuth flow; do not implement a hand-rolled Google token exchange.
3. NestJS verifies Firebase ID tokens using Firebase Admin SDK. It must not trust client-supplied role, permission, branch, owner, or account-status claims.
4. ARIMAS GYM remains the authority for staff activation, roles, permissions, branch assignments, member linkage, and business authorization. A successful Firebase login does not automatically create an OWNER or staff assignment.
5. Cloud Firestore is the intended Firebase application database. The data model, indexes, Security Rules, server access patterns, transactions, audit history, and migration/cutover must be designed and tested before production data is moved.
6. Firestore server access through Firebase Admin SDK bypasses Firestore Security Rules. Every server endpoint must therefore enforce authentication, authorization, branch scope, validation, and audit requirements itself. Client-side Firestore access must be denied by default until explicitly required and separately reviewed.
7. Never dual-write PostgreSQL and Firestore as competing sources of truth. Use a defined migration/cutover plan with reconciliation and rollback criteria.

## Critical migration safeguards

- Preserve the existing double-entry ledger invariants, immutable payment/refund records, idempotency, audit trail, and atomic business workflows. Do not translate SQL transactions into multiple non-atomic Firestore writes.
- Design Firestore aggregates/documents around Firestore transaction limits and contention; prove atomicity for subscription sales, payments, refunds, cash sessions, and ledger posting before cutover.
- Existing scrypt password hashes cannot be assumed importable as Firebase passwords. Plan a verified password-reset/re-enrollment flow; never attempt to copy password hashes into Firebase.
- Link Google identities to existing staff/member records only after a verified, unambiguous account-linking process. Never auto-grant privileges based only on an email address or Google profile.
- Keep Firebase Web API configuration separate from server credentials. A Firebase Web API key is not a service-account private key; service-account credentials must remain in secret storage.
- Add authorized domains, provider settings, OAuth client configuration, Firestore rules, and indexes only after confirming project ownership/access and reviewing the exact production settings.
- Do not disable the current login path or remove PostgreSQL until migration acceptance gates pass and the owner explicitly approves cutover.

## Execution phases

### FBA-00 — Skills and project verification
- Install and read the appropriate Firebase agent skills for Codex.
- Verify the existing Firebase project and Web App ID through authorized Firebase tooling.
- Record enabled Authentication providers, authorized domains, Firestore database location/state, and current app configuration without exposing secrets.
- Identify required configuration values and secret names; do not invent missing values.

### FBA-01 — Authentication foundation
- Add Firebase Web SDK and a typed, environment-driven client configuration.
- Implement Email/Password and Google Sign-In in the React login experience.
- Add backend Firebase Admin token verification and a secure identity-to-existing-ARIMAS-user mapping.
- Retain server-side roles, branch permissions, account status checks, audit events, throttling, and logout/revocation semantics.
- Add tests for invalid/expired/revoked tokens, disabled users, unknown identities, account linking, and privilege escalation attempts.
- Keep existing login available until acceptance tests and owner-approved cutover.

### FBA-02 — Firestore model and rules
- Design collections/documents and query/index requirements for the actual ARIMAS GYM domains.
- Start with deny-by-default Firestore Security Rules and emulator tests.
- Document which access is server-only and which client reads, if any, are permitted.
- Add App Check only with a tested rollout plan; do not use it as a substitute for authorization.

### FBA-03 — Data migration and consistency
- Define deterministic IDs, data mapping, migration checkpoints, reconciliation reports, and rollback.
- Prove transactional handling for financial and membership workflows.
- Validate immutable history, money precision, idempotency, branch scoping, and audit continuity.
- No production dual-write or cutover without explicit approval.

### FBA-04 — Production rollout
- Configure Firebase secrets and public web configuration using the correct environment mechanisms.
- Deploy reviewed Security Rules and indexes.
- Run staging acceptance, backup/restore rehearsal, migration reconciliation, and rollback rehearsal.
- Cut over only after explicit owner approval; remove legacy PostgreSQL/JWT paths only after verified stabilization.

## Acceptance gates

- Email/Password sign-in and Google Sign-In both work against project `arimasgym`.
- Firebase ID tokens are verified server-side; forged, expired, revoked, and wrong-project tokens are rejected.
- Existing staff role and branch permissions remain server-authoritative.
- Google sign-in cannot create or elevate an owner/staff account without approved account linking.
- Firestore rules deny unauthenticated and unauthorized access; emulator tests cover cross-user and cross-branch access.
- Financial invariants, audit immutability, idempotency, and retry behavior are preserved.
- No credentials are committed and no production cutover occurs without explicit approval.

## Configuration still required

The Firebase project and Web App identifiers above are known. The Firebase Web App configuration (including API key, auth domain, and project configuration) and server-side Firebase Admin credentials have not been retrieved or verified in this repository. Obtain them from the existing Firebase project using authorized tooling and store server credentials only in secret management. Do not guess these values.
