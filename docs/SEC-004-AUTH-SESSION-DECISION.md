# SEC-004 — Authentication, Session and Recovery Decision

**Date:** 2026-12-06  
**Status:** Decision record; forced-password-change baseline merged in PR #29 (`d9564039a760f825b1c79b8bd3c0c8d7c665885c`) and strict session-version/role/status invalidation merged in PR #32 (`a89d40fc9ac9ab4d90f95b034fc671f1adc3cd74`); CI runs `47606698027` and `47607725767` passed.  
**Scope:** Single-organization, multi-branch ARIMAS Gym Core. This is not a SaaS tenant-authentication policy.

## 1. Verified current controls

- Staff access tokens use HS256 and default to 900 seconds (15 minutes).
- Refresh tokens default to 30 days, are stored only as SHA-256 hashes, rotate on use and revoke the whole token family when a spent token is reused.
- Staff identity, account status, role assignments and branch scope are loaded from PostgreSQL on every protected request.
- Staff and member JWT audiences are separate.
- Passwords use Node scrypt with `N=16384, r=8, p=5`, 64-byte key, 16-byte salt; minimum password length is 12 characters. The OWASP Password Storage Cheat Sheet lists `N=2^14, r=8, p=5` as equivalent to `N=2^17, r=8, p=1`; it keeps 16 MiB per hash (about 140 ms locally). Hashes made with the first release's `p=1` still verify and are re-hashed on the next successful staff login without changing `sessionVersion`. The unknown-user dummy hash uses the current parameters so failed lookups cost the same.
- Staff login is limited to 5 attempts/minute/client IP; refresh is limited to 30 requests/minute/client IP.
- Member OTP sender defaults to `disabled` in production; `log` and `memory` senders are rejected in production.
- There is no staff MFA, self-service password recovery, persistent per-account lockout or device/session management UI.

## 2. Decisions

### SEC-004-D1 — Administrator-issued temporary passwords

**Decision: enforce a mandatory password change after every administrator reset and on first login for newly created staff accounts.**

- New staff accounts are created with `mustChangePassword=true` before they can receive a login. `POST /staff/:userId/password` sets the flag, increments `sessionVersion`, revokes all refresh tokens and writes the audit event in one database transaction.
- `sessionVersion` is a required claim in access tokens and is compared strictly against the current user row on every staff and member request. Tokens missing the claim are rejected; there is no legacy default-to-zero fallback. Incrementing it invalidates all previously issued access tokens immediately, not merely after the 15-minute expiry.
- While `mustChangePassword=true`, only `GET /auth/me` and `POST /auth/password` are allowed for the staff audience.
- The password-change operation clears the flag, increments `sessionVersion` again, revokes all staff and member refresh sessions for the shared User identity, and writes its audit event atomically.
- Staff role/branch assignment changes and both disable/enable status transitions also increment `sessionVersion` and revoke all refresh sessions in the same transaction as their audit event. Re-enabling an account cannot revive an old access token.
- The Admin Dashboard must render the forced-change screen before loading branch data or tabs.
- Existing accounts default to `mustChangePassword=false` and `sessionVersion=0` in the migration. A follow-up migration revokes all pre-version refresh-token rows; existing access tokens without `sv` are rejected, so users must sign in again after rollout.

### SEC-004-D2 — Staff MFA

**Decision: MFA is a production-release gate for privileged staff, but is not implemented in this change.**

- Require TOTP-based MFA for OWNER, BRANCH_MANAGER and ACCOUNTANT before public production rollout.
- Do not use SMS/WhatsApp as the staff MFA factor. Those channels remain subject to delivery-provider reliability and SIM-swap risks.
- TOTP secrets must be encrypted at rest using a dedicated key supplied by a secret manager/KMS, separate from JWT signing secrets.
- Enrollment must require password re-authentication; activation requires verifying a live TOTP.
- Recovery codes must be one-time, cryptographically random, stored only as hashes and audited when used.
- Privileged financial/refund/permission-changing actions should later support step-up re-authentication.
- Do not store a plaintext TOTP secret or recovery code in the User row, audit log, or ordinary application logs.

**Why deferred:** the repository has no secret-manager/KMS integration, enrollment UX, recovery-code flow or MFA provider decision. Implementing TOTP without these controls would create a weaker recovery path than the existing password flow.

### SEC-004-D3 — Password recovery

**Decision: no public self-service staff password recovery until a verified recovery channel exists.**

- Staff recovery is administrator-issued temporary password plus mandatory change on next login.
- Member login continues to use OTP; production OTP remains disabled until an SMS/WhatsApp provider, delivery verification, abuse controls and operational ownership are approved.
- Never log or expose OTP values, reset passwords, access tokens or refresh tokens.

### SEC-004-D4 — Session lifetime and throttling

**Decision: retain current defaults for this release; do not silently change user session behavior.**

- Access token: 15 minutes by default.
- Refresh token: 30 days by default, with one-time rotation and reuse detection.
- Staff login: 5 attempts/minute/client IP.
- Refresh: 30 requests/minute/client IP.
- Current throttling is process-local. Before horizontal multi-instance deployment, replace it with a shared rate-limit store and add per-account progressive throttling/alerting. Do not add account lockout that an attacker can trivially use to deny service.

## 3. Implemented in SEC-004

- Added `users.must_change_password` and `users.session_version`.
- Admin reset requires a password change before any other staff API or dashboard screen can be used.
- Access-token session version is required and strictly checked for both staff and member audiences; legacy tokens without the claim are rejected.
- Role/branch assignment changes and disable/enable status transitions increment session version and revoke all refresh audiences atomically.
- A follow-up migration revokes pre-session-version refresh rows; all users must sign in again after rollout.
- Password change/reset, role/branch assignment changes, and disable/enable increment session version and revoke all identity refresh sessions in the same transaction as the audit record.
- Legacy JWTs without the `sv` claim are rejected; the follow-up migration revokes legacy refresh-token rows.
- `GET /auth/me` exposes `mustChangePassword`; only it and `POST /auth/password` are permitted during forced change.
- Admin UI renders a blocking temporary-password change screen.
- E2E and browser tests cover reset, immediate old-token invalidation, restricted access, password change and re-login. PR #32 adds missing-version rejection, refresh expiry/audience/concurrency, role/status revocation, and cross-audience refresh invalidation. Additional regression coverage verifies missing-version tokens, refresh expiry/audience/concurrency, role changes, status re-enable, and cross-audience refresh revocation.

## 4. Remaining release gates

1. Implement and verify TOTP MFA, encrypted secret storage, recovery codes and step-up flows.
2. Choose and connect a production member OTP provider; keep `OTP_SENDER=disabled` until verified.
3. Configure a shared rate-limit store before multi-instance deployment.
4. Review actual production JWT/refresh TTL settings and secret rotation procedures during deployment readiness.
5. Do not claim MFA, self-service password recovery, distributed throttling or device management as implemented.
