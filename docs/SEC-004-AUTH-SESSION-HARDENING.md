# SEC-004 — Authentication and Session Hardening

**Date:** 2026-12-06  
**Status:** Implemented in candidate branch; CI pending  
**Scope:** Staff and member authentication in the single-organization, multi-branch operational core.

## 1. Decisions

### 1.1 Access-token invalidation

Access tokens are no longer valid solely because their JWT signature and expiry are valid. Every issued token carries the user's current `authVersion`. The authentication guard compares that claim with the current database value on every protected request.

Increment `authVersion` and revoke all refresh-token sessions in the same database transaction when:
- A staff member changes their own password.
- An owner resets another staff member's password.
- Staff role/branch assignments change.
- A staff account is disabled or re-enabled.

This prevents an old access token from becoming valid again after a disabled account is re-enabled, and prevents an old token from silently inheriting newly granted roles or branches. The version is shared by staff and member audiences because one User identity may back both roles; all access tokens and refresh sessions for that identity are invalidated together.

The database migration adds `users.auth_version INTEGER NOT NULL DEFAULT 0`. The migration also revokes all pre-existing refresh-token rows. Tokens issued before this migration do not contain the required claim and will be rejected after deployment; all users must sign in again once the migration is applied. No production migration was run as part of this work.

### 1.2 Refresh-token policy

- Refresh tokens remain opaque random values; only SHA-256 hashes are stored.
- Staff and member audiences remain distinct.
- A refresh token must be unexpired, unrevoked, and match the requested audience.
- Rotation consumes the old token and persists the replacement in one transaction.
- A replay or concurrent duplicate refresh revokes the whole family and writes an audit event.
- Logout revokes the token family; unknown tokens still receive the same no-content response.
- Password, role and status changes revoke refresh sessions in the same transaction as the mutation and audit row.

### 1.3 Password recovery and MFA

**No self-service password recovery or MFA is added in this release.** The current supported recovery path is:
- An authenticated staff member changes their own password after proving the current password.
- An authorized OWNER resets another staff member's password.
- There is no self-service recovery flow for a locked-out OWNER account.

MFA is deferred until enrollment, second-factor delivery, backup/recovery codes, device replacement, lockout recovery and audit requirements are designed together. It must not be represented as implemented. Before production deployment with valuable member/financial data, the owner-account recovery procedure and MFA policy require an explicit operational decision and rehearsal. Do not improvise direct production database edits as a recovery method.

## 2. Existing controls retained

- Staff login: 5 attempts per minute per client IP.
- Refresh: 30 requests per minute per client IP.
- Global API throttle: 300 requests per minute per client IP.
- Express trusts exactly one reverse-proxy hop for client-IP rate limiting; deployment topology must continue to match that assumption.
- Passwords use Node scrypt with per-password random salt and timing-safe comparison.
- Unknown identifiers use a dummy password hash to reduce timing-based account enumeration.
- Staff and member JWT audiences are distinct; authorization, active status and branch assignments are re-read from the database on every request.
- Access-token default lifetime is 15 minutes; refresh-token default lifetime is 30 days (environment bounds remain enforced).

## 3. Verification added

E2E coverage verifies:
- Expired access token rejection.
- Expired refresh token rejection without token mutation.
- Staff refresh token rejection on the member refresh endpoint, without token mutation.
- Concurrent refresh requests produce at most one successful rotation; replay revokes the family.
- Password change invalidates already-issued access and refresh tokens immediately.
- Staff assignment changes invalidate existing access and refresh sessions.
- Owner password reset invalidates the target's existing access token.
- Disable followed by re-enable does not revive an old access token.
- Existing tests retain coverage for wrong password, disabled user, no staff role, login throttling, forged JWT, refresh replay, logout and dynamic status/assignment checks.

## 4. Remaining limitations

1. MFA is not implemented.
2. There is no self-service OWNER account recovery workflow.
3. The throttler uses its configured in-process storage; multi-instance deployments require a shared rate-limit store before horizontal scaling.
4. Rate limiting is keyed by client IP, not by a normalized account identifier. Do not add account lockouts without a denial-of-service analysis.
5. The one-hop trusted-proxy setting must be checked against the actual production ingress topology.
6. This work does not deploy migrations, change production secrets, or modify production data.
