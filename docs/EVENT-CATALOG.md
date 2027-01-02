# ARIMAS GYM — Event and Audit Catalog

**Document ID:** DOC-009 · **Baseline:** `main @ 42267311d232f35e338c13bfbe625a967edcf389`

## 1. Audit records are not integration events

- Current durable accountability records are stored in append-only `AuditLog` and written through `AuditService.record()` (owner bootstrap writes its row in the same transaction).
- EVT-002 now provides PostgreSQL outbox/inbox persistence and worker lifecycle primitives. A supervised dispatcher process, event bus, BullMQ/Redis worker and external publisher are not enabled.
- Action codes below are audit records. They are not messages delivered to other modules or services.
- Attendance attempts are persisted separately in immutable `AccessDecision`; QR nonce claims are persisted in `UsedQrNonce`.

## 2. Audit record contract

| Field | Meaning / rule |
|---|---|
| action | Stable uppercase action code |
| entity / entityId | Aggregate category and affected record |
| actorUserId / actorRoles | Actor identity and role snapshot; member audience uses MEMBER |
| branchId | Operational branch, null for organization-wide/unresolved cases |
| requestId | Correlation ID from request context |
| data | Minimal safe metadata only; never credentials, password, OTP, tokens, secrets or full request body |
| createdAt | Database timestamp; append-only |

AuditService recursively rejects sensitive key names (password, passphrase, OTP, access/refresh token, token hash, authorization, secret, credential). Sensitive business mutation and audit insert share one transaction; audit failure rolls back the mutation. SQL triggers prohibit UPDATE/DELETE of audit rows.

## 3. Current audit action inventory

| Domain | Action | Entity | Trigger |
|---|---|---|---|
| Organization | `BRANCH_CREATED`, `BRANCH_UPDATED`, `BRANCH_HOURS_UPDATED` | branch | Branch create/update; weekly hours replaced (before/after) |
| Organization | `BRANCH_CLOSURE_CREATED`, `BRANCH_CLOSURE_DELETED` | branch_closure | F-52 closure days |
| Identity | `OWNER_CREATED` | user | First-owner CLI bootstrap |
| Identity | `STAFF_CREATED`, `STAFF_UPDATED`, `STAFF_ASSIGNMENTS_CHANGED`, `STAFF_PASSWORD_RESET` | user | Staff administration |
| Authentication | `STAFF_LOGIN_FAILED`, `STAFF_LOGIN_SUCCEEDED`, `PASSWORD_CHANGED` | user | Staff authentication/password |
| Authentication | `STAFF_LOGOUT`, `MEMBER_LOGOUT` | user | Logout; action selected by token audience |
| Authentication | `REFRESH_TOKEN_REUSED`, `REFRESH_SESSION_REVOKED` | user | Refresh replay or session revocation |
| Member | `MEMBER_CREATED`, `MEMBER_UPDATED`, `MEMBER_TRANSFERRED`, `MEMBER_LOGIN_SUCCEEDED` | member/user | Member lifecycle and member OTP login |
| Member | `MEMBER_MERGED`, `MEMBER_DUPLICATE_DISMISSED`, `MEMBERS_EXPORTED` | member | A duplicate closed into the member who stays (written on both files), two members marked as two people, the members list taken as a file, with the filters and the number of rows (SMALL-01) |
| CRM | `LEAD_CREATED`, `LEAD_UPDATED`, `LEAD_FOLLOW_UP_RECORDED`, `LEAD_CONVERTED` | lead | Lead lifecycle |
| Plans | `PLAN_CREATED`, `PLAN_UPDATED` | plan | Plan administration |
| Subscriptions | `SUBSCRIPTION_SOLD`, `SUBSCRIPTION_FROZEN`, `SUBSCRIPTION_UNFROZEN`, `SUBSCRIPTION_CANCELLED` | subscription | Subscription lifecycle |
| Finance | `CASH_SESSION_OPENED`, `CASH_SESSION_CLOSED`, `PAYMENT_COLLECTED`, `PAYMENT_REFUNDED` | cash_session/payment | Cash and payment mutations |
| Finance | `PAYMENT_ALLOCATED`, `PAYMENT_ALLOCATION_REVERSED`, `INVOICE_ISSUED`, `CREDIT_NOTE_ISSUED` | payment/invoice/credit_note | Allocation and financial documents |
| Imports | `MEMBERS_IMPORTED` | branch | Successful CSV import |
| Leads | `LEADS_IMPORTED` | branch | Successful CSV import of leads (LEADS-01) |
| Leads | `LEAD_ASSIGNED` | lead, or branch for several | Open leads given to a staff member or taken back (LEADS-02) |
| Calls and follow-up | `FOLLOW_UP_TEMPLATE_CREATED`, `FOLLOW_UP_TEMPLATE_UPDATED`, `FOLLOW_UP_TEMPLATE_DELETED`, `FOLLOW_UP_TEMPLATES_ADDED`, `FOLLOW_UP_SEQUENCE_CREATED`, `FOLLOW_UP_SEQUENCE_UPDATED`, `FOLLOW_UP_SEQUENCE_DELETED`, `FOLLOW_UP_SETTINGS_UPDATED`, `FOLLOW_UP_RUN_STARTED`, `FOLLOW_UP_RUN_FINISHED`, `FOLLOW_UP_RUN_STOPPED` | follow_up_template, follow_up_sequence, follow_up_settings, follow_up_run | Ready texts, steps and a branch's rules written, changed or deleted, and a person's steps started, finished or stopped (FOLLOW-UP-01). A contact with a lead keeps `LEAD_FOLLOW_UP_RECORDED`, with its channel and result; one with a member that nobody had planned is `MEMBER_CONTACT_RECORDED` on member_follow_up. No note is copied |
| Fitness | `FITNESS_LIBRARY_IMPORTED` | meal or exercise | Successful CSV import into the library (FIT-PLANS-02) |
| Care | `FEEDBACK_CREATED`, `FEEDBACK_UPDATED`, `FEEDBACK_ASSIGNED`, `FEEDBACK_NOTE_ADDED`, `FEEDBACK_STATUS_CHANGED`, `FEEDBACK_RATED` | member_feedback | A complaint or suggestion and its steps, without its words (CARE-01) |
| Team | `TASK_CREATED`, `TASK_UPDATED`, `TASK_ASSIGNED`, `TASK_NOTE_ADDED`, `TASK_STATUS_CHANGED` | staff_task | A team task and its steps, without its words (TASKS-01) |
| Staff shifts | `HR_SHIFT_SWAP_REQUESTED`, `HR_SHIFT_SWAP_ACCEPTED`, `HR_SHIFT_SWAP_DECLINED`, `HR_SHIFT_SWAP_APPROVED`, `HR_SHIFT_SWAP_REJECTED`, `HR_SHIFT_SWAP_CANCELLED` | shift_swap_request | A shift exchanged or covered between two colleagues, without its reason (SHIFT-SWAP-01) |
| Staff shifts | `HR_TIME_PERMIT_REQUESTED`, `HR_TIME_PERMIT_APPROVED`, `HR_TIME_PERMIT_REJECTED`, `HR_TIME_PERMIT_CANCELLED` | time_permit | A permit to arrive late, leave early or go out, without its reason (SHIFT-SWAP-01) |
| Sales targets | `SALES_TARGET_SET`, `SALES_TARGET_REMOVED`, `SALES_TARGETS_COPIED` | sales_target | A monthly sales target written, changed, taken off or copied from the month before, with its amount and the one before, without its note (TARGETS-01). Its bonus is in it since SALES-TEAM-01 |
| Sales team | `SELLER_HANDOVER` | seller_handover | A seller's customers given to another, one record for each person who took some, with the counts and the reason (SALES-TEAM-01). The leads that moved also write `crm.lead.assigned` |
| Trainers' targets | `TRAINER_TARGET_SET`, `TRAINER_TARGET_REMOVED`, `TRAINER_TARGETS_COPIED` | trainer_target | A trainer's monthly target written, changed, taken off or copied from the month before, with its sessions, renewal percentage and bonus and the ones before, without its note (TRN-TARGETS-01). A bonus reaches a payslip with the payroll month, whose own events tell when |
| Commissions | `COMMISSION_RATES_SET` | commission_rate | The commission rates of a branch, or of one person there, from a month on, with the rates before (COMM-01). What is earned is written with the payroll month, whose own events tell when |
| Salary advances | `ADVANCE_SETTINGS_UPDATED`, `ADVANCE_REQUESTED`, `ADVANCE_APPROVED`, `ADVANCE_REJECTED`, `ADVANCE_WITHDRAWN`, `ADVANCE_PAID`, `ADVANCE_RETURNED` | salary_advance_settings, salary_advance | What a branch allows, and each step of an advance from the request to its payment or its return, with the amount and the journal entry (ADV-01). The payslip that takes it is written with the payroll month |
| Allowances and overtime | `PAY_EXTRA_SETTINGS_UPDATED`, `OVERTIME_APPROVED`, `OVERTIME_REJECTED`, `OVERTIME_DECISION_UNDONE`, `ALLOWANCE_REQUESTED`, `ALLOWANCE_APPROVED`, `ALLOWANCE_REJECTED`, `ALLOWANCE_WITHDRAWN`, `ALLOWANCE_STOPPED` | pay_extra_settings, overtime_approval, employee_allowance | What a branch allows, each decision about the minutes worked after a shift, and each step of a fixed allowance with its amount and months, without the notes (PAY-EXTRAS-01). The payslip that pays them is written with the payroll month |
| Staff reviews | `HR_REVIEW_SAVED`, `HR_REVIEW_SHARED`, `HR_REVIEW_REOPENED`, `HR_REVIEW_REMOVED`, `HR_REVIEW_ACKNOWLEDGED` | staff_review | A monthly review of an employee saved as a draft, shared, taken back, deleted or read, without its words (REVIEWS-01) |
| Staff reviews | `HR_REVIEW_CRITERIA_UPDATED` | staff_review_criteria | The items every review scores, changed for the whole club (REVIEWS-01) |
| WhatsApp inbox | `WHATSAPP_INBOX_ANSWERED`, `WHATSAPP_CONVERSATION_UPDATED` | whatsapp_conversation | An answer written in the inbox, with its length, or a conversation closed, opened, given to somebody or moved; never the words or the phone number (WA-010) |
| WhatsApp inbox | `WHATSAPP_INBOX_SETTINGS_UPDATED` | whatsapp_settings | The inbox switched on or off, or one of its two limits changed, with what they were before (WA-010) |
| Staff points | `POINT_RULES_SAVED` | staff_point_rules | What each thing is worth in points, or the points switched on or off, for the whole club, with what it was before (POINTS-01) |
| Staff points | `POINT_AWARD_GIVEN`, `POINT_AWARD_CANCELLED` | staff_point_award | A badge given to an employee or taken back, with its points, without the reason (POINTS-01) |
| Accounting | `MANUAL_JOURNAL_CREATED`, `MANUAL_JOURNAL_APPROVED`, `MANUAL_JOURNAL_REJECTED`, `MANUAL_JOURNAL_WITHDRAWN`, `MANUAL_JOURNAL_REVERSED` | manual_journal | A journal written and its steps, with its number and total, without its note (ACC-02) |
| Accounting | `OTHER_INCOME_RECORDED`, `OTHER_INCOME_REVERSED` | other_income | Money in that is no subscription, sale or booking, recorded or taken back (ACC-02) |
| Accounting | `LEDGER_ACCOUNT_CREATED`, `LEDGER_ACCOUNT_UPDATED`, `ACCOUNTING_SETTINGS_UPDATED` | ledger_account, accounting_settings | The chart of accounts or a branch's accounting rules changed, before and after (ACC-02) |
| Bank | `BANK_STATEMENT_CREATED`, `BANK_STATEMENT_UPDATED`, `BANK_STATEMENT_REMOVED`, `BANK_STATEMENT_CLOSED`, `BANK_STATEMENT_REOPENED` | bank_statement | A statement of a money account and its steps, with its days and balances, the difference it closed with and the reason (FIN-PAGES-01) |
| Bank | `BANK_LINES_ADDED`, `BANK_LINE_REMOVED`, `BANK_LINE_MATCHED`, `BANK_LINE_UNMATCHED`, `BANK_AUTO_MATCHED`, `BANK_ENTRIES_OFFSET`, `BANK_OFFSET_UNDONE` | bank_statement | Lines of a statement written, tied to the books or untied, with the bank charge posted from them (FIN-PAGES-01). No outbox event: the charge itself is a journal entry |
| Assets | `ASSET_ADDED`, `ASSET_UPDATED`, `ASSET_REMOVED`, `ASSET_MAINTENANCE_ADDED`, `ASSET_MAINTENANCE_UPDATED`, `ASSET_DISPOSED`, `ASSET_DISPOSAL_REVERSED` | fixed_asset | An asset and its steps, with its number, amounts and reason (FIN-PAGES-01) |
| Assets | `DEPRECIATION_POSTED`, `DEPRECIATION_REVERSED` | depreciation_run | A month's depreciation of a branch posted or taken back, with its total (FIN-PAGES-01) |
| Finance settings | `FINANCE_SETTINGS_UPDATED`, `ASSET_CATEGORY_CREATED`, `ASSET_CATEGORY_UPDATED`, `INVOICE_TEMPLATE_UPDATED` | finance_settings, asset_category, invoice_template | The least cost of an asset, the budget warning, a kind of asset or the printed invoice changed, before and after (FIN-PAGES-01) |
| Budgets | `BUDGETS_SAVED`, `BUDGETS_COPIED` | expense_budget | A month's budgets written or copied to others (FIN-PAGES-01) |
| Offers | `COUPON_CREATED`, `COUPON_UPDATED`, `COUPON_DELETED` | coupon | A coupon and its terms, before and after (SMALL-01) |
| Trainers | `TRAINER_PROFILE_SAVED` | trainer_profile | What was written about a trainer: the specialities, the starting year and whether there is a text (TRN-FILE-01) |
| Trainers | `TRAINER_CERTIFICATE_ADDED`, `TRAINER_CERTIFICATE_CHANGED`, `TRAINER_CERTIFICATE_REMOVED` | trainer_certificate | The certificate's title and its trainer (TRN-FILE-01) |
| Trainers | `TRAINER_APPOINTMENT_PLANNED`, `TRAINER_APPOINTMENT_MOVED`, `TRAINER_APPOINTMENT_CANCELLED`, `TRAINER_APPOINTMENT_MISSED`, `TRAINER_APPOINTMENT_DONE`, `TRAINER_APPOINTMENT_REOPENED` | trainer_appointment | A planned session and what became of it. The trainer session itself stays `SUBSCRIPTION_TRAINER_SESSION_COMPLETED` (TRN-FILE-01) |
| Finance | `PAYMENT_METHODS_UPDATED` | branch | The ways of paying of a branch, before and after (SMALL-01) |
| Guides | `GUIDE_CREATED`, `GUIDE_UPDATED`, `GUIDE_DELETED` | guide | A guide of the how-to library, by its title (SMALL-01) |

## 4. Current event-delivery architecture

| Capability | Current state |
|---|---|
| Audit storage | PostgreSQL AuditLog |
| Atomic audit writes | Implemented for sensitive mutations |
| Append-only protection | SQL trigger |
| Sensitive audit payload filter | Implemented in AuditService |
| Outbox table | Implemented (`outbox_events`) |
| Event dispatcher | Existing EVT-002 dispatcher primitives; production worker remains separately gated |
| Queue / worker | BullMQ/Redis not wired |
| Consumer deduplication | Inbox uniqueness + transactional `processOnce`; NOT-002 Member consumer implemented in draft PR #266, not production activated |
| Retry / dead-letter / replay | Bounded retry, dead-letter and replay primitives implemented; no operator API/runbook |
| Production notifications | No SMS/WhatsApp/email provider verified |

## 5. EVT-002 event envelope — FOUNDATION IMPLEMENTED

The outbox schema and append service implement the versioned envelope below:
- `eventId` (UUID), `eventType` (namespaced), `schemaVersion`, `occurredAt` (UTC);
- `aggregateType`, `aggregateId`, optional `branchId`;
- actor ID and role snapshot, `correlationId`, `causationId`, consumer idempotency key;
- explicit `currency` for money-bearing events;
- minimal versioned payload with no credentials, OTPs, tokens or unnecessary PII.

**Required guarantees:** outbox insert in the same transaction as source mutation; safe claim/dispatch; bounded retry/backoff; consumer idempotency; visible dead-letter and operator replay; retention/cleanup; metrics and alerting. Never treat notification delivery as proof of payment or access.


## 6. Versioned domain-event contracts — DEFINED; LISTED TRANSACTIONAL PRODUCERS ENABLED

The following contracts describe approved event shapes. The following producer contracts are appended transactionally to the outbox: `identity.staff.created`, `identity.staff.assignments_changed`, `identity.staff.profile_updated`, `organization.branch.created`, `organization.branch.updated`, `organization.branch.hours_updated`, `organization.branch.closure_created`, `organization.branch.closure_deleted`, all three member lifecycle events, `crm.lead.created`, `crm.lead.updated`, `crm.lead.follow_up_recorded`, `crm.lead.assigned`, `crm.lead.converted`, the four `care.feedback.*` events, the three `team.task.*` events, plan create/update/branch-price events, all four subscription lifecycle events, payment collected/refunded, explicit payment allocation create/reversal, automatic payment allocation release during credit-note processing, invoice issued, credit note issued, cash session closed, access decision recorded and batch member import committed. No events are externally dispatched or delivered. Producer names refer to the transaction-owning service.

### Common envelope (schema version 1)

| Field | Type | Rule |
|---|---|---|
| eventId | UUID | Globally unique; immutable; primary delivery idempotency key |
| eventType | namespaced string | Stable lowercase domain name from the catalog below |
| schemaVersion | integer | Starts at 1; incompatible payload change requires a new version |
| occurredAt | UTC timestamp | Event occurrence timestamp assigned inside the source transaction, not dispatch time |
| aggregateType / aggregateId | string / UUID | Aggregate whose lifecycle changed |
| aggregateVersion | integer | Monotonic per aggregate; enables stale/out-of-order detection |
| branchId | UUID or null | Operational branch; null only for organization-wide events |
| actorUserId / actorRoles | UUID or string array | Actor snapshot; nullable for system-originated changes |
| correlationId / causationId | string or null | Request/workflow correlation and triggering event reference |
| currency | ISO 4217 code or null | Required for money-bearing events; never infer from current branch settings |
| payload | versioned object | IDs, state transition and minimal metadata only; no credentials or unnecessary PII |

### Event catalog

| Event type | Producer transaction | Aggregate | Minimal payload | Candidate consumers | Idempotency / ordering |
|---|---|---|---|---|---|
| identity.staff.created | OrgService staff creation + audit | user | userId, assignments, branchIds | Admin alerts, HR projection | eventId; per-user sequence (enabled) |
| identity.staff.assignments_changed | OrgService assignment replacement + audit | user | userId, addedAssignments, removedAssignments | Permission cache invalidation, HR projection | eventId; per-user sequence (enabled) |
| identity.staff.profile_updated | OrgService staff profile update + audit | user | userId, changedFieldNames | HR projection, profile cache invalidation | eventId; per-user sequence (enabled) |
| organization.branch.created | OrgService branch creation + audit | branch | branchId, code, currency, timezone | Branch directory projection | eventId; per-branch sequence (enabled) |
| organization.branch.updated | OrgService branch update + audit | branch | branchId, changedFieldNames | Branch directory/config projection | eventId; per-branch sequence (enabled) |
| organization.branch.hours_updated | BranchScheduleService weekly hours replacement + audit | branch | branchId, intervals (weekday/open/close minutes) | Attendance/device schedule projection | eventId; per-branch sequence (enabled) |
| organization.branch.closure_created | BranchScheduleService closure creation + audit | branch | branchId, closureId, startsOn, endsOn | Attendance/device schedule projection | eventId; per-branch sequence (enabled) |
| organization.branch.closure_deleted | BranchScheduleService closure deletion + audit | branch | branchId, closureId, startsOn, endsOn | Attendance/device schedule projection | eventId; per-branch sequence (enabled) |
| member.created | MembersService.create + audit | member | memberId, branchId, memberNo | CRM projection, welcome notification | eventId; per-member sequence |
| member.updated | MembersService.update + audit | member | memberId, branchId, changedFieldNames | CRM projection | eventId; per-member sequence |
| member.transferred | MembersService.transfer + audit | member | memberId, fromBranchId, toBranchId | Branch projections, member notification | eventId; per-member sequence |
| member.merged | MemberMergeService.merge + audit (SMALL-01) | member | memberId, closedMemberId, branchId | Branch projections, member app sign-in | eventId; per-member sequence |
| membership.plan.created | SubscriptionsService plan creation + audit | plan | planId, branchId, plan snapshot | Member app plan catalogue | eventId; per-plan sequence (enabled) |
| membership.plan.updated | SubscriptionsService plan update + audit | plan | planId, branchId, changedFieldNames, plan snapshot | Member app plan catalogue | eventId; per-plan sequence (enabled) |
| membership.plan.branch_price_set | SubscriptionsService branch price upsert + audit | plan | planId, branchId, price, currency, previousPrice | Branch plan catalogue | eventId; per-plan sequence (enabled) |
| membership.plan.branch_price_removed | SubscriptionsService branch price removal + audit | plan | planId, branchId, removedPrice, currency | Branch plan catalogue | eventId; per-plan sequence (enabled) |
| crm.lead.created | LeadsService create + audit; one per row of a leads file (LeadViewsService import) | lead | leadId, branchId, status | CRM pipeline projection | eventId; per-lead sequence (enabled) |
| crm.lead.updated | LeadsService update + audit | lead | leadId, branchId, previousStatus, status, changedFieldNames | CRM pipeline projection | eventId; per-lead sequence (enabled) |
| crm.lead.follow_up_recorded | LeadsService follow-up + audit | lead | leadId, followUpId, branchId, status transition, nextFollowUpAt | CRM follow-up automation | eventId; per-lead sequence (enabled) |
| crm.lead.assigned | LeadAssignService.assign + audit (LEADS-02); HandoverService.handOver (SALES-TEAM-01) | lead | leadId, branchId, previousAssignedToId, assignedToId | CRM pipeline projection, staff app | eventId; per-lead sequence (enabled) |
| crm.lead.converted | LeadsService.convert transaction; also MembersService.create when a new member's phone matches an open invited lead (REF-001) | lead | leadId, memberId, branchId | CRM reporting, follow-up automation | eventId; per-lead sequence (enabled) |
| care.feedback.created | FeedbackService.create or MemberFeedbackService.create + audit (CARE-01) | member_feedback | feedbackId, branchId, memberId, kind, status, assignedToId; never the words | Staff app | eventId; per-case sequence |
| care.feedback.assigned | FeedbackService.assign + audit (CARE-01) | member_feedback | the same | Staff app | eventId; per-case sequence |
| care.feedback.status_changed | FeedbackService.setStatus + audit (CARE-01) | member_feedback | the same | Member app, a later message to the member | eventId; per-case sequence |
| care.feedback.rated | FeedbackService.rate or MemberFeedbackService.rate + audit (CARE-01) | member_feedback | the same | Reporting | eventId; per-case sequence |
| team.task.created | TasksService.create, or TasksService.setStatus when a repeating task writes its next one + audit (TASKS-01) | staff_task | taskId, branchId, status, priority, dueOn, assignedToId; never the words | Staff app | eventId; per-task sequence |
| team.task.assigned | TasksService.assign + audit (TASKS-01) | staff_task | the same | Staff app | eventId; per-task sequence |
| team.task.status_changed | TasksService.setStatus, or .tick when the first step starts a task + audit (TASKS-01) | staff_task | the same | Staff app, reporting | eventId; per-task sequence |
| membership.referral_reward.granted | SubscriptionsService sale (REF-001: the invited friend's first paid subscription) + audit | subscription | subscriptionId, memberId (inviter), leadId, friendMemberId, days, previousEndDate, endDate | Member app, access projection | eventId; per-subscription sequence |
| membership.subscription.sold | SubscriptionsService sale + invoice/ledger effects + audit | subscription | subscriptionId, memberId, branchId, invoiceId, amount, currency | Member app, receipt/reminder workflow | eventId; per-subscription sequence (enabled) |
| NOT-002 consumer: `membership.subscription.sold` | `MemberSubscriptionSoldHandler` (draft PR #266) | Member | `Member.id` owner; source event ID scalar; category/content key allow-listed | Member in-app inbox only | `ConsumerInbox.processOnce` + unique `(memberId, sourceEventId, category)`; independent from WhatsApp consumer |
| membership.subscription.frozen | SubscriptionsService freeze + audit | subscription | subscriptionId, memberId, branchId, startDate, endDate | Member app, access projection | eventId; per-subscription sequence (enabled) |
| membership.subscription.unfrozen | SubscriptionsService unfreeze + audit | subscription | subscriptionId, memberId, branchId, effectiveEndDate, creditedDays | Member app, access projection | eventId; per-subscription sequence (enabled) |
| membership.subscription.cancelled | SubscriptionsService cancel + audit | subscription | subscriptionId, memberId, branchId, cancelledAt | Member app, access projection | eventId; per-subscription sequence (enabled) |
| finance.payment.collected | FinanceService payment + journal + allocation effects + audit | payment | paymentId, memberId, branchId, amount, currency, method | Receipt delivery, reconciliation | eventId; per-payment sequence (enabled) |
| finance.payment.refunded | FinanceService refund + reversing journal + audit | payment | refundPaymentId, originalPaymentId, memberId, branchId, amount, currency | Receipt delivery, reconciliation | eventId; per-original-payment sequence (enabled) |
| finance.payment.allocation_created | InvoicesService allocation + audit | payment | allocationId, paymentId, invoiceId, amount, currency | Invoice projection, member statement | eventId; per-payment sequence (enabled for explicit allocation flow) |
| finance.payment.allocation_reversed | InvoicesService explicit allocation reversal + audit | payment | allocationId, paymentId, invoiceId, amount, currency | Invoice projection, member statement | eventId; per-payment sequence (enabled for explicit reversal flow) |
| finance.payment.allocation_released | InvoicesService credit-note allocation release + audit | payment | allocationId, paymentId, invoiceId, creditNoteId, releasedAmount, currency | Invoice projection, member statement, reconciliation | eventId; per-payment sequence |
| finance.invoice.issued | InvoicesService immutable invoice + journal + audit | invoice | invoiceId, invoiceNo, memberId, branchId, total, currency | Invoice delivery, reporting | eventId; per-invoice sequence (enabled) |
| finance.credit_note.issued | InvoicesService credit note + reversing journal + audit | credit_note | creditNoteId, invoiceId, total, currency | Invoice delivery, reconciliation | eventId; per-credit-note sequence (enabled) |
| operations.access_decision.recorded | AttendanceService persisted AccessDecision | access_decision | decisionId, branchId, memberId, subscriptionId, result, reason, method | Occupancy/device projection, access analytics | eventId; per-decision sequence (enabled); do not retry an access decision itself |
| operations.members.imported | ImportsService atomic member import + audit | branch | importId, branchId, importedCount, withSubscription, openingBalanceTotal, currency | Import reporting, branch member projection | eventId; per-branch sequence (enabled) |
| finance.expense.posted | ExpensesService record or approve + journal + audit (EXP-01) | expense | expenseId, branchId, categoryId, amount, currency, method | Reporting, reconciliation | eventId; per-expense sequence (enabled) |
| finance.expense.reversed | ExpensesService reverse + opposite journal entry + audit (EXP-01) | expense | expenseId, branchId, amount, currency | Reporting, reconciliation | eventId; per-expense sequence (enabled) |
| finance.manual_journal.posted | JournalsService create or approve + journal + audit (ACC-02) | manual_journal | journalId, branchId, total, currency, entryDate | Reporting, reconciliation | eventId; per-journal sequence (enabled) |
| finance.manual_journal.reversed | JournalsService reverse + opposite journal entry + audit (ACC-02) | manual_journal | journalId, branchId, total, currency | Reporting, reconciliation | eventId; per-journal sequence (enabled) |
| finance.other_income.posted | OtherIncomeService record + journal + audit (ACC-02) | other_income | incomeId, branchId, accountCode, amount, currency, method | Reporting, reconciliation | eventId; per-income sequence (enabled) |
| finance.other_income.reversed | OtherIncomeService reverse + opposite journal entry + audit (ACC-02) | other_income | incomeId, branchId, amount, currency | Reporting, reconciliation | eventId; per-income sequence (enabled) |
| finance.cash_session.closed | FinanceService close session + reconciliation effects + audit | cash_session | cashSessionId, branchId, countedCash, expectedCash, difference, currency | Daily reconciliation, manager alert | eventId; per-session sequence (enabled) |

### Delivery and retry contract (for EVT-002)

- The outbox row is inserted in the **same database transaction** as the source mutation and audit row. If the transaction rolls back, the event does not exist.
- Dispatch is at-least-once. A successful external acknowledgement marks delivery; timeouts and retryable failures may cause redelivery.
- Use bounded exponential backoff with jitter, a maximum attempt count, a visible dead-letter state and an operator-controlled replay. Replay keeps the original eventId.
- Every consumer has an inbox/deduplication key on (consumerName, eventId); applying a duplicate must be a no-op.
- Preserve per-aggregate order using aggregateVersion. Do not promise global ordering across branches or aggregates.
- A consumer must validate schemaVersion and eventType, reject unsupported major payload versions, and never infer currency or branch from mutable current records.
- Notification consumers are best-effort side effects. Message delivery is never proof of payment, subscription activation or access authorization.
- PII policy: event payloads contain stable IDs and minimal state, not full names, phone numbers, DOB, passwords, OTPs, tokens, raw requests or payment credentials. Consumers fetch authorized current details through application services.
- Retention, encryption, access to dead-letter payloads and cleanup must be designed before enabling external consumers.

### Source-of-truth boundaries

- The relational database and existing domain services remain authoritative; event consumers are projections/side effects only.
- Ledger entries are still written only through LedgerService. An event cannot post or amend money.
- Access decisions are made synchronously by the backend. Event delivery cannot grant or revoke access.
- AuditLog remains append-only accountability history and is not repurposed as an outbox.
- Do not add tenant_id. SaaS control-plane events belong to a separate future integration boundary.

## 7. Proposed event taxonomy — PARTIALLY PERSISTED; NOT EXTERNALLY PUBLISHED

Names and consumers above are contracts. Producer transactions listed in section 6 are persisted to the outbox and covered by domain acceptance tests; this does not mean they are externally published or delivered. No consumer may depend on an event until its consumer contract and delivery path are implemented and CI validates them.

