# NOTIF-HUB-02 — Enhanced club notification centre

**Status:** Approved implementation scope for a separate draft PR stacked on NOT-002 integration.  
**Audience:** Staff dashboard only in this slice; Member inbox remains a separate Member-authenticated API and UI integration is deferred until a member-facing frontend exists.  
**Persistence:** No new tables or migrations.

## Architecture and identity

- Extend the existing `NotificationsModule` and `NotificationBell`; do not create a second centre or microservice.
- Staff read-state ownership remains `StaffNotificationRead.userId = User.id`; staff authentication also resolves to `User.id`.
- The member durable inbox remains owned by `Member.id`; a Member token resolves the member from authenticated context. `User.id` is never used as the Member notification owner.
- Do not use `EmployeeProfile.id` or `StaffAssignment.id` as the staff recipient key. Neither is the staff login principal.
- Keep staff source collection server-side and permission/branch-scoped. Client filters can only narrow the already-authorized response.
- Keep `LedgerService`, access decisions, membership state and business approvals outside notification actions.

## User experience

Extend the existing responsive bell/full-panel with:
- club-domain filters for subscriptions, members/follow-ups, finance/cash, HR, communications, services/bookings, and store/inventory; these group existing authorized alert kinds without changing the API category contract;
- status filters: all, unread, read;
- branch filter based only on branches present in the authorized response;
- text search over localized title/body/branch, without querying hidden data;
- newest-first ordering with stable fallback to source order when timestamps are invalid;
- explicit refresh, retry, loading, stale/error and no-results states;
- mark one read, mark filtered visible items read, and mark all read;
- clear counts for total and unread, with filter controls usable by keyboard and screen readers;
- Arabic RTL and English LTR, phone sheet and desktop full-panel behavior.

## Safety and non-goals

- Filtering is presentation-only; the server remains authoritative for authorization and branch scope.
- A card action only opens the source feature; it does not approve, pay, renew, grant access, or mutate business state.
- Do not turn audit rows into notifications or notifications into tasks.
- No new event subscriptions, background jobs, push, email, WhatsApp, OTP, campaigns, archive, tenantId, generic polymorphic recipient table, or production worker activation.
- Unknown future kinds retain the existing safe generic card fallback.

## Acceptance criteria

1. Existing staff notification sources, role receive permissions and per-user overrides remain unchanged.
2. Member and staff APIs reject the other audience and cannot read or mark the other audience's records.
3. Status, category, branch and search filters compose correctly; branch options come only from authorized returned cards.
4. Mark-filtered-read sends only currently visible unread keys; mark-all-read preserves existing semantics.
5. Refresh failure is visible and retryable; stale responses cannot overwrite newer state.
6. Arabic/English, keyboard operation, responsive panel and existing navigation actions remain covered by tests.
7. No schema migration, financial mutation, access change, production deploy or worker activation is introduced.
