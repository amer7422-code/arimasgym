# ARIMAS GYM — AI Architecture and Governance v1.0

**Date:** 2026-12-07  
**Status:** TARGET ARCHITECTURE — approved direction, **nothing in this document is implemented** in `main @ 343d243ffdad2051eae2ad86bf4ed2c4c273006f`. No AI route, table, provider or permission exists today.  
**Companion documents:** [MASTER-DELIVERY-AND-ARCHITECTURE-PLAN-v1.0.md](MASTER-DELIVERY-AND-ARCHITECTURE-PLAN-v1.0.md) (overall target), [EXECUTION-BACKLOG-v1.2.1.md](EXECUTION-BACKLOG-v1.2.1.md) EPIC P (tasks), [ARCHITECTURE.md](ARCHITECTURE.md) (current system only).

## 0. Owner decisions recorded (2026-12-07)

| Decision | Value | Meaning |
|---|---|---|
| Product AI | **full** | AI features are part of the product roadmap: assistant, insights, CRM, finance explanation. |
| Development agents | **controlled** | Coding agents work only in a development environment, through reviewable PRs, with human approval before merge and deploy. |
| Provider strategy | **agnostic** | No business logic depends on one AI vendor; providers are swappable adapters. |
| Core changes | **allowed when justified** | The current core may be improved or partly redesigned when a reconciliation shows an engineering need, with a measurable improvement, preserved data integrity and no broken clients. **Never only to make room for AI.** |

Hard limits that no AI feature can lift:

- AI never decides a balance, an access/entry decision, a permission grant, a price, or posts/alters a journal entry.
- AI acts only through existing application services, under the requesting user's permissions and branch scope. No direct SQL, no direct table writes.
- Single organization, many branches. No `tenant_id`, no multi-tenant conversion.
- Notifications or AI messages are never proof that a financial operation succeeded.

## 1. Target layering

```text
Experience       Admin dashboard · Member app · Staff app · Reception · AI Assistant panel
API/Application  NestJS · authentication · authorization · application services · API contracts
Domain core      Organization & branches · Identity & RBAC · Members & CRM · Subscriptions ·
                 Entitlements & access · Attendance · Finance & ledger · POS & inventory ·
                 Scheduling & PT · HR & staff · Notifications · Reports & analytics
Data             PostgreSQL (authoritative) · Prisma · migrations · read models · audit
Integration      Payments · devices · messaging · printing · events · AI providers

AI platform (separate module, calls the core only through authorized services):
  AI Gateway · Provider adapters · Context engine · Tool registry · Governance · Evaluation

Development agents (outside the gym runtime, no production access):
  Repository analysis · code generation · tests · security review · pull requests
```

Dependency direction: `ai/*` may depend on domain application services and read models; no domain module depends on `ai/*`. Disabling the AI module must leave every core flow working (kill switch, §6).

## 2. AI modules

| Module | Responsibility | Authority limit |
|---|---|---|
| AI Gateway | One entry point for model calls: routing, timeouts, retries, structured output validation | No business logic |
| Provider adapters | One adapter per vendor behind `AIProvider` | Swappable; no vendor types outside the adapter |
| Context engine | Builds the context for a request from authorized read models | Only data the requesting user may read, scoped to their branches |
| Tool registry | Declares each tool: input schema, required permission, sensitivity, approval need | Each tool maps to one existing application service call |
| AI Assistant | Explains, answers, drafts, proposes actions | Executes only tools allowed for the user; sensitive tools wait for approval |
| Business intelligence | Branch performance, churn/renewal risk, trend explanations | Uses reconciled data; labels estimates as estimates |
| CRM intelligence | Lead follow-up suggestions, win-back campaign drafts | Sends nothing without a messaging policy, consent and human approval |
| Finance intelligence | Explains reports and variances, flags entries worth review | Read-only; never posts, reverses or allocates |
| AI governance | Audit, privacy filtering, retention, per-feature enable/disable | Can switch any AI capability off at once |
| Evaluation | Quality, accuracy, safety, latency and cost against fixed datasets | A model/prompt change cannot ship without passing |

Examples of allowed behaviour: explain why subscriptions dropped in a branch; list subscriptions likely not to renew; draft a win-back campaign; summarize branch sales; help reception find information they are allowed to see; explain a trial-balance variance and point to the entries that deserve review; draft a report or message.

## 3. Internal contracts (stable, vendor-neutral)

| Contract | Responsibility |
|---|---|
| `AIProvider` | Send a model request, return text/structured output, usage and finish reason |
| `AIModelRouter` | Choose provider and model per task type, with optional fallback |
| `AIContextProvider` | Return authorized context for a user, branch scope and task |
| `AITool` | Execute one bounded operation by calling an application service |
| `AIToolAuthorizer` | Check user, branch scope and permission before every tool call |
| `AIApprovalService` | Create, approve, reject and expire pending sensitive actions |
| `AIAuditService` | Record requests, tool calls, approvals and outcomes (metadata, not raw secrets) |
| `AIEvaluationService` | Run evaluation suites and store results |
| `AIUsageMeter` | Tokens, latency and estimated cost per run, provider and feature |
| `AIPrivacyFilter` | Minimize and mask personal/sensitive data before it leaves the system |

Rule: every `AITool` calls an existing application service, inherits its validation, idempotency, audit and branch-scope checks, and is denied when `AIToolAuthorizer` denies the human user.

## 4. Target API (none of these routes exist yet)

| Route | Use |
|---|---|
| `POST /ai/assistant/messages` | Send a question to the assistant |
| `GET /ai/assistant/conversations` | List the caller's conversations |
| `GET /ai/assistant/conversations/:id` | Read one conversation |
| `POST /ai/assistant/actions/:id/approve` | Approve a pending action |
| `POST /ai/assistant/actions/:id/reject` | Reject a pending action |
| `GET /ai/insights` · `GET /ai/insights/:id` | Insights list and detail |
| `GET /ai/admin/providers` | Provider configuration (no secret values) |
| `GET /ai/admin/usage` | Usage and cost |
| `GET /ai/admin/evaluations` | Evaluation results |

These follow the existing API versioning decision ([API-VERSIONING-DECISION.md](API-VERSIONING-DECISION.md)); no `/api/v1` prefix is imposed on the system for AI. Each route is added to OpenAPI and `api:verify` in the PR that implements it.

## 5. Target data (added per phase, never all at once)

| Entity | Purpose | Key fields |
|---|---|---|
| `ai_provider_configs` | Provider settings | provider, model, enabled, secret **reference** (not the key) |
| `ai_conversations` | Conversations | user, branch scope, status, timestamps |
| `ai_messages` | Messages | conversation, role, content or content reference, metadata |
| `ai_runs` | Model runs | model, status, latency, token usage |
| `ai_tool_calls` | Tool calls | tool, argument metadata, result status |
| `ai_approvals` | Pending sensitive actions | requester, approver, action, status, expiry |
| `ai_usage_records` | Cost | provider, model, tokens, estimated cost |
| `ai_knowledge_sources` | Knowledge sources | type, owner, version, status |
| `ai_evaluations` | Evaluation results | dataset, model, score, result |
| `ai_audit_events` | AI audit (or rows in the existing append-only `audit_logs`; decide in AI-AUD-001) | actor, action, scope, timestamp |

Data rules:

- Provider keys live in the platform secret store (Render env today), never in PostgreSQL in clear.
- Store the minimum content needed; each table gets a retention period before it ships.
- No copy of the ledger in a separate AI store; AI reads reconciled read models.
- No pgvector, Redis or new datastore until a measured need is shown (AI-CTX-001 decides with numbers).
- Knowledge indexing only from authorized, versioned sources.

## 6. Governance, security and failure

- **Kill switch:** one setting disables all AI features; the core keeps working and the UI hides AI entry points.
- **Prompt injection:** retrieved documents, member notes and messages are untrusted data; tool calls are re-authorized server-side regardless of what the model asked for; structured outputs are schema-validated.
- **Branch isolation:** context and tools are filtered by the same branch scope as REST routes (per-branch permissions).
- **Approvals:** any tool that changes data or contacts a person requires human approval in the first release.
- **Privacy:** minimize, mask phone numbers and health data, record what was sent to which provider, honour retention and deletion.
- **Cost:** per-feature and per-day usage limits; usage visible to the owner.

## 7. Core review tracks (the "core is not sacred" rule)

| Area | Review question | Acceptance for a change |
|---|---|---|
| Module boundaries | Dependencies and data ownership | No cycles; one owner per table |
| Finance | Revenue timing, invoices, allocations | Journals and balances reconcile before and after |
| Authorization | Branch scope and permission interpretation | No unauthorized access in e2e |
| API | Contract and error consistency | Existing clients unbroken |
| Database | Relations, indexes, constraints | Data integrity; safe expand/contract migration |
| Events | Outbox and retries | No lost or duplicated events |
| Frontend | Gradual React + TypeScript move | Current functions preserved |
| Operations | Backup, restore, monitoring | Restore proven |

**Open finance decision (CORE-FIN-001):** today a subscription sale posts `Dr 1100 / Cr 4000` at sale time ([FINANCIAL-ARCHITECTURE.md](FINANCIAL-ARCHITECTURE.md), `subscriptions.service.ts`). Deferred revenue recognized over the service period may be the better policy. This is an **accounting decision for the owner/accountant first**; no migration or `LedgerService` change until it is decided and documented.

## 8. Development agents (controlled)

- Development environment only; no production secrets, no production database, no production migrations.
- No self-merge, no self-deploy; every change is a reviewable PR with test evidence.
- Changes to finance, auth, permissions or migrations need explicit human review.
- A task is not closed without test evidence (CI run id, counts).

## 9. Test and acceptance gates

**Core:** unit tests for domain rules; integration tests for transactions; e2e for permissions and branch scope; finance/subscription/attendance regression; migration compatibility.

**AI:** provider swap without business-logic change; provider failure and configured fallback; structured-output validation; prompt-injection suite (documents, messages, retrieved data); no cross-branch leakage; disallowed tools refused; sensitive actions blocked without approval; latency, cost and failure-rate measured; quality on a fixed question set; kill switch and graceful degradation.

**Development agents:** no production secrets; no production migration; no self-merge/deploy; no unreviewed finance changes; no task closed without evidence; every change through a PR.

## 10. Traceability

Every AI feature is traced as: Requirement → Module → Database → Service → API → UI → Permission → Test → Acceptance evidence, in [REQUIREMENTS-TRACEABILITY.md](REQUIREMENTS-TRACEABILITY.md) when implemented.
