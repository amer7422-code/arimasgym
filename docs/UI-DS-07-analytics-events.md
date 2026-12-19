# UI-DS-07 — Privacy-safe UI analytics and conversion events

**Status:** implementation slice  
**Dependency:** UI-DS-06 RTL/LTR and accessibility baseline  
**Scope:** frontend-only, first-party interaction instrumentation and in-memory session counters

## Purpose

Provide a small, typed and privacy-safe vocabulary for measuring navigation and confirmed acquisition/sales outcomes in the ARIMAS staff interface. This is UI instrumentation, not a replacement for domain events, audit records, reports or the transactional outbox.

## Event contract

The frontend emits the following fixed event names:

| Event | Emitted only when | Allowed properties |
|---|---|---|
| `screen_viewed` | An authenticated staff screen becomes active after route authorization | screen key |
| `navigation_selected` | Staff explicitly selects an in-app destination | screen key |
| `lead_created` | The lead creation API confirms success | none |
| `lead_converted` | The lead conversion API confirms success | none |
| `member_created` | Member enrollment or lead conversion API confirms success | none |
| `subscription_sold` | Enrollment confirms a member + subscription operation | none |
| `pos_sale_completed` | POS sale API or sale-attempt resolution confirms SOLD | none |

Mutation events are emitted after server confirmation only. Failed requests, held orders, pending attempts, retries without a confirmed outcome and cancelled sales do not count as conversions or completed sales. POS idempotency recovery uses an in-memory dedupe key so a repeated SOLD response in the same tab does not count twice.

## Privacy and security

1. Events are in-memory only and dispatched through the same-page `arimas:ui-analytics` CustomEvent.
2. Aggregate counters reset when the page is reloaded or the tab is closed. No event is transmitted, persisted, or sent to a third-party SDK.
3. Never include member, lead, employee, user, branch, invoice, sale or payment identifiers; names; phone/email; free-text notes; amounts; currency; payment references; tokens; credentials; or permission results.
4. Dedupe keys may use a record identifier internally for the current JavaScript session only; they are never attached to an event or stored.
5. Do not use analytics events to make access, membership, finance, pricing, staff or permission decisions.
6. The backend domain-event/outbox catalog and append-only audit remain authoritative for business facts. UI event counts are not accounting records.

## Measurement boundary

The current UI slice exposes per-tab aggregate event counts, including lead creation and conversion counts. It does **not** claim an organization-wide or branch-level conversion rate: reliable cohort attribution across staff, branches, sessions and dates requires an explicitly approved backend analytics contract and permission-scoped reporting. Existing financial and operational reports remain server-derived and authoritative.

## Non-goals

- No backend/API, database, schema, RBAC, branch-scope or business-rule changes.
- No analytics SDK, third-party network call, cookie, localStorage/sessionStorage, fingerprinting or user profiling.
- No event payloads with personal, financial or business-record data.
- No new dashboard, KPI card, funnel visualization or exported analytics report in this slice.
- No replacement or duplication of domain events, audit logs, Outbox, or notification consumers.

## Acceptance criteria

1. Events have a fixed typed vocabulary and timestamps.
2. Only confirmed server outcomes emit conversion/sale events.
3. A duplicate confirmed POS resolution in one tab is counted once.
4. Counters are aggregate-only, in-memory and reset on reload.
5. Tests prove event dispatch, count updates, deduplication and absence of record identifiers from payloads.
6. Existing API contracts, permissions, branch scope, finance behavior and existing reports are unchanged.
7. UI-DS-06 accessibility/RTL changes remain in the dependency branch and are not rewritten here.
