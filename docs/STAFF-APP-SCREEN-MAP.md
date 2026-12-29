# ARIMAS GYM — Staff App Screen Map

> **Freshness and runtime correction — 29 December 2026:** The current staff web interface source on main `6fa1b61cb8116399e3fdd94e74e4875ab7a89cec` is `frontend/` (React + TypeScript + Vite + Tailwind CSS v4), served from `admin-v2/` at `/admin/`; older `admin/*` descriptions are legacy. This document describes a proposed native Staff App, not an existing Flutter client. Keep web UI availability and future native-app scope separate.


**Document ID:** DOC-011 · **Baseline:** `main @ ba72bb65b92f78789d67a86696c1c57d04733ff8`  
**Status:** The current staff web UI source on the audited baseline is `frontend/` (React + TypeScript + Vite + Tailwind CSS v4), built to `admin-v2/` and served at `/admin/`. No Flutter staff app is represented by this web-console status.

## 1. Client boundary

A future staff app must use STAFF audience tokens and the same backend permissions/branch-scope checks as the web console. It must not duplicate role rules or make local access decisions.

## 2. Proposed screen map

| Screen ID | Screen | Existing API contract | Permission | Current status |
|---|---|---|---|---|
| SAPP-001 | Staff sign-in | `POST /auth/staff/login`, `GET /auth/me` | Public login; authenticated identity | API exists; app absent |
| SAPP-002 | Password/session | `POST /auth/password`, refresh/logout | Authenticated staff | API exists; app absent |
| SAPP-003 | Branch context | `GET /branches` | Staff authentication; backend filters visible branches | API exists; app absent |
| SAPP-004 | Reception / QR scanner | `POST /check-ins`, `GET /check-ins` | `checkin.record` for recording; `checkin.history.read` for history | API exists; app absent |
| SAPP-005 | Member search/profile | `GET /members`, detail, statement | `member.read` | API exists; app absent |
| SAPP-006 | Member create/edit/transfer | `POST/PATCH /members`, transfer | `member.write` | API exists; app absent |
| SAPP-007 | Leads/follow-up | `/leads`, follow-ups, convert | `lead.manage`, plus `member.write` for conversion | API exists; app absent |
| SAPP-008 | Plans/subscriptions | `/plans`, `/subscriptions`, freeze/unfreeze/cancel | `plan.manage`, `subscription.sell/freeze/cancel` | API exists; app absent |
| SAPP-009 | Cash/payments | `/cash-sessions`, `/payments`, allocations/refunds | `cash.session`, `payment.collect/allocate/refund` | API exists; app absent |
| SAPP-010 | Invoice read | `GET /invoices`, detail | `invoice.read` | Read API exists; issue UI/API absent |
| SAPP-011 | Reports | `GET /reports/*` | `report.view` | API exists; app absent |
| SAPP-012 | Audit review | `GET /audit-logs` | `audit.read` | Read-only API exists; app absent |
| SAPP-013 | Staff/branch/plan administration | `/staff`, `/branches`, `/plans` | `staff.manage`, `branch.manage`, `plan.manage` | Admin web only |
| SAPP-014 | Offline/device status | None | No device/offline permission contract | Not implemented |

## 3. Mobile security and interaction requirements

- Load roles, permissions and branch scope from `GET /auth/me`; backend re-enforces every request.
- Hiding a control is not authorization; out-of-scope API calls must fail.
- Financial commands require confirmation, idempotency key, server response and receipt reconciliation.
- QR scanning submits to backend; the device never decides ALLOWED/DENIED.
- Offline cache may be read-only after privacy review. No offline payments, subscription sales, permission changes or access grants.
- Encrypt local sensitive data and clear it on logout/revocation.
- KIOSK remains limited to check-in; it must not gain member search, finance or administration.
- Support Arabic RTL, English LTR, accessibility and managed-device policy.

## 4. Current web console is separate

The current staff web console is sourced from `frontend/` (React + TypeScript + Vite + Tailwind CSS v4), with build output in `admin-v2/` served at `/admin/` on the audited main baseline. Older `admin/index.html` / `admin/app.js` descriptions are historical and must not be used as the current source definition. The Flutter staff app is a separate future client.

## 5. Dependencies

1. Stabilize API response DTOs/versioning (DOC-008).
2. Finalize screen/action-to-permission mapping.
3. Define secure storage, device enrollment, offline policy and remote logout.
4. Implement Flutter screens with API integration and failure/empty/loading states.
5. Add device E2E tests for audience separation, branch denial, idempotent finance and QR flows.
6. Add notifications only after transactional outbox and consent design.
7. Complete operational monitoring and managed-device release checks.

All SAPP screens remain PLANNED until Flutter project and tested workflows exist.
