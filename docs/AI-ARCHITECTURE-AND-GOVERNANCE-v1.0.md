# ARIMAS GYM — AI Architecture and Governance v1.0

**Date:** 2026-12-07  
**Status:** TARGET ARCHITECTURE — approved strategic direction; no AI route, table, provider or permission is implemented in main at baseline 343d243.  
**Companion documents:** MASTER-DELIVERY-AND-ARCHITECTURE-PLAN-v1.0.md (delivery authority), EXECUTION-BACKLOG-v1.2.1.md EPIC P (tasks), ARCHITECTURE.md (current system only).

## 0. Owner decisions (2026-12-07)

| Decision | Approved value | Interpretation |
|---|---|---|
| Product AI | Full strategic direction | Design for a broad AI-enabled product over time; implementation is incremental by independently approved use case and release gate. This is not approval to build all AI domains at once. |
| Development Agents | Controlled | Agents may analyze, propose, code, test and open PRs in isolated development environments. Human approval is required before merge and deployment. |
| Provider Strategy | Agnostic | Provider-neutral contracts and replaceable adapters; provider choice is verified against privacy, residency, cost, quality and operational requirements. |
| Core evolution | Allowed when justified | Improve or redesign current core components only when reconciliation proves a measurable engineering need, data integrity is preserved, and existing clients/workflows remain compatible or have a controlled migration. Never change core merely to make room for AI. |

The system remains one gym organization with multiple branches. This project is not the separate multi-tenant SaaS platform.

## 1. Non-negotiable authority boundaries

- AI is never the source of truth for balances, payment success, journal entries, access decisions, prices, entitlements or permission grants.
- AI does not write SQL or access database credentials. It cannot read arbitrary tables.
- Any future tool call is treated as an untrusted request. The server validates its schema, authenticated actor, permission, branch scope, resource ownership and business preconditions on every invocation.
- The model cannot select or enlarge its own authorization scope, impersonate another user, or turn retrieved text into executable instructions.
- The first Product AI release is read-only. It has no write tools, approval workflow or outbound messaging.
- AI outages, latency, quota exhaustion or kill switch must not impair member registration, subscription sales, collection, refunds, attendance, access decisions or other core operations.
- Notifications or model responses are never proof that a financial or operational transaction succeeded.

## 2. Target architecture and dependency direction

AI Gateway begins as an internal module in the existing NestJS Modular Monolith. It is not a separately deployed microservice at the outset.

| Layer/module | Responsibility | Boundary |
|---|---|---|
| AI Gateway | Orchestrate requests, timeouts, quotas, structured-output validation and provider selection | No domain business rules |
| Provider adapters | Translate the neutral provider contract to each vendor | Vendor-specific types stay inside adapters |
| Use-case service | Own the management-assistant query flow | First release is read-only and narrowly scoped |
| Context builder | Build the minimum context from approved report/read services | Server-derived user and branch scope only |
| Read/report adapters | Call existing authorized report/application services | No direct SQL or arbitrary table reads |
| Output validator | Validate response shape, numeric claims and source references | Model output is untrusted |
| Governance/telemetry | Kill switch, privacy filtering, audit metadata, limits and cost | Does not replace operational AuditLog |
| Evaluation | Fixed question set, correctness, leakage, latency and cost | Required before model/prompt/provider changes ship |

Dependency direction: AI may call approved application/report services; domain modules must not depend on AI. No AI abstraction is allowed to become a dependency of core transactions.

Development agents are a separate development-time capability, outside the gym runtime and production network boundary.

## 3. Product AI roadmap: broad target, staged delivery

The full strategic direction may eventually include management insights, CRM assistance, financial explanation, reception knowledge assistance and other use cases. Each requires its own data classification, owner, acceptance dataset, permissions, cost budget and release approval.

### 3.1 First release — Management Assistant (read-only)

The first and only initial use case is an administrative assistant that answers questions using existing, trusted, server-generated reports.

Example: “Summarize subscriptions for Branch A last month and compare them with the previous month.”

Initial scope:
- Read only approved subscription/report aggregates for a requested date range and a branch the current user is authorized to view.
- Explain totals and comparisons already calculated by the application.
- State branch, date range, currency and report/source used.
- Distinguish missing data from zero; never infer or fabricate a number.
- If the question is ambiguous or unsupported, ask for clarification or return a safe “not supported” response.
- Do not access member-level PII unless a separately approved requirement proves it necessary. The initial use case should work from aggregates.
- Do not persist full conversation history by default. Decide whether minimal request metadata is sufficient before adding storage.

Explicitly excluded from the first release:
- CRM recommendations or campaign sending.
- Financial posting, payment actions, invoice changes or journal analysis that requires member-level detail.
- Member or staff personal-data search.
- Access-control or entitlement decisions.
- Data-changing tools, approvals, autonomous actions and outbound communications.
- Vector databases, new queues, Redis or a separate AI database without measured need.

### 3.2 Proposed pilot success measures

These are proposed acceptance targets, not measured results. Establish a manual/report-only baseline and a fixed, owner-reviewed evaluation set before the pilot. Recalibrate targets if the baseline or dataset shows they are not meaningful; record the decision.

| Measure | Proposed target / method |
|---|---|
| Numeric correctness | At least 99% exact agreement with the authoritative report values on the approved evaluation set |
| Branch/data leakage | Zero unauthorized branch or record disclosures in positive and negative tests |
| Unsupported claims | Zero invented numeric values; unsupported questions must be declined or clarified |
| Source traceability | Every reported number identifies its report/source, branch, date range and currency |
| Material correction rate | At most 2% of evaluated answers require a material factual correction |
| Latency | p95 at or below 8 seconds for the defined pilot workload, excluding explicitly documented upstream report delays |
| Cost | Record cost per successful answer and enforce a budget/limit approved before pilot activation; no arbitrary dollar budget is assumed here |
| Operational isolation | AI timeout, provider failure, quota exhaustion and kill switch leave all core workflows unaffected |

Evaluation data must cover multiple branches, users with different branch permissions, currencies, date boundaries/time zones, empty periods, missing data, and comparative periods. Use synthetic or appropriately anonymized data unless a separately approved privacy review permits otherwise.

## 4. Untrusted outputs, tools and authorization

All model output, including structured JSON and tool arguments, is untrusted.

For every future tool invocation:
1. Validate the complete argument object against a strict server-owned schema; reject unknown fields and unsafe coercions.
2. Derive actor identity from the authenticated server session, never from model output.
3. Derive allowed branches from current server-side authorization state; do not trust branch IDs supplied by the model.
4. Re-check permission, resource ownership and domain preconditions at execution time.
5. Call one explicit application service; never execute model-generated SQL or generic database operations.
6. Apply idempotency and existing audit/business invariants where relevant.
7. Return only the minimum authorized result to the model.

Retrieved documents, member notes, imported data, messages and web content are untrusted data, not system instructions. Prompt-injection defenses must be backed by server-side authorization; prompt wording alone is not a security boundary.

No tool registry is needed for the first release beyond a small, fixed allowlist of read-only report operations. General-purpose tools are prohibited.

## 5. Provider-neutral contracts

Candidate internal contracts, to be finalized only after the first use case is specified:

| Contract | Responsibility |
|---|---|
| AIProvider | Send a request and return normalized content, finish reason, usage and provider metadata |
| AIModelRouter | Select an allowed provider/model for a task under policy constraints |
| AIContextProvider | Build authorized, minimal context from approved read services |
| AIOutputValidator | Validate response schema, source references and numeric consistency |
| AIPrivacyFilter | Minimize and mask data before external processing |
| AIUsageMeter | Record token usage, latency and estimated cost |
| AIAuditService | Record AI-specific security/operational metadata |
| AIEvaluationService | Run the fixed evaluation and regression suites |

Fallback to another provider is allowed only when that provider has independently passed the same privacy, residency, data-processing, quality and cost requirements. Provider agnosticism does not mean sending data to any available vendor.

## 6. API and persistence status

No AI endpoint is an approved public contract at this stage. Candidate routes may be designed after AI-USE-001 and AI-DATA-001, then reviewed against existing API conventions and OpenAPI verification. Do not publish /ai routes as implemented or add them to the current API contract inventory before an implementation PR.

No AI schema is approved. Candidate persistence entities (conversation, message, run, usage, evaluation or audit metadata) are design options only. Add only what the first use case demonstrably needs. A stateless or minimally persisted first release is preferred until retention and deletion requirements are agreed.

If persistence becomes necessary:
- Keep PostgreSQL as the system of record unless measured requirements justify another store.
- Do not copy the financial ledger into an AI store.
- Store provider secret references only; secrets remain in the platform secret store.
- Define purpose, data classification, retention, deletion, access policy and indexes for each field before migration.
- Do not add pgvector, Redis, queues or a separate datastore without a documented performance/operational need.
- No raw prompt or response logging by default; capture only the minimum metadata needed for support, security and evaluation.

## 7. Data protection and provider review

Before any provider receives production context, AI-SEC-001 must document:
- Data classes permitted, prohibited and requiring explicit approval.
- Purpose limitation and minimum context for the use case.
- PII redaction and exclusion of health/fitness-sensitive data unless separately approved.
- Provider terms, retention/training settings, subprocessors, processing region/residency, deletion and incident obligations, verified from the selected provider's current contract and configuration.
- Encryption in transit, secret custody/rotation and access review.
- User notice/consent where required by applicable policy or law.
- Retention and deletion periods for requests, metadata, evaluation records and any persisted content.
- What is recorded in logs and how sensitive content is redacted.

Do not assume privacy settings, no-training guarantees or data residency from a provider name or marketing statement.

## 8. AI audit, approvals and operational audit

AI-specific audit is logically separate from the existing operational AuditLog and financial journal. It is not a substitute for either.

For the first release, record only necessary metadata such as:
- Authenticated actor reference and authorized branch scope.
- Use-case and request correlation IDs.
- Provider/model/version and prompt/template version.
- Report/read-source identifiers and query parameters after redaction.
- Validation outcome, refusal/error category, latency, token usage and estimated cost.
- Kill-switch, rate-limit and provider-failure events.

Do not store raw secrets, unnecessary member data or unrestricted prompt/response content. Define retention and access controls before activation.

Approvals are not part of the first release. If future use cases propose changes or external communications, the model may only prepare a draft. A currently authorized human must approve the exact action and immutable transaction payload. Approval is single-use, time-limited, bound to the payload/version and expires if relevant data or authorization changes. The server revalidates permission and preconditions immediately before execution. No standing approval or delegated AI authority is permitted. Finance posting, access decisions, prices and permission grants remain outside autonomous execution.

## 9. Failure, cost and safe degradation

Every AI request must have:
- Per-user, per-branch and global rate limits appropriate to the role.
- Per-feature and per-period cost ceilings, with owner-visible usage.
- A bounded timeout, bounded retries and circuit breaker.
- Explicit provider error and unavailable states; no fabricated fallback answer.
- A kill switch that disables AI entry points and request handling.
- Graceful degradation: report screens and all core operations continue without AI.
- Monitoring for error rate, latency, token usage, estimated cost and provider availability.

Do not put AI calls in synchronous payment, subscription sale, check-in, entitlement or access-decision paths.

## 10. Development agents — controlled

- Run in isolated development environments with repository-scoped least privilege.
- No production secrets, production database credentials, production migrations or production service access.
- May inspect code, propose plans, edit isolated branches, run tests and open PRs.
- No self-merge, no self-deploy, no production configuration changes.
- Human review is mandatory for all merges; explicit human approval is mandatory for deploys.
- Finance, authentication, authorization, data migrations and security-sensitive changes require specialist/human review.
- A task is not complete without reproducible test evidence and a reviewable diff.

## 11. Core review tracks

| Area | Review | Acceptance for a change |
|---|---|---|
| Module boundaries | Dependencies and data ownership | No cycles; one owner per table |
| Finance | Revenue timing, invoices, allocations | Journals and balances reconcile before/after |
| Authorization | Branch scope and permission interpretation | No unauthorized access in negative E2E tests |
| API | Contract and error consistency | Existing clients remain compatible |
| Database | Relations, indexes, constraints | Data integrity; safe expand/migrate/verify/contract |
| Events | Outbox and retries | No lost or duplicated events |
| Frontend | Gradual React + TypeScript migration | Existing accepted workflows preserved |
| Operations | Backup, restore and monitoring | Restore and alert paths proven |

Open finance decision CORE-FIN-001: current subscription sale posting and possible deferred revenue recognition require an explicit accounting decision before any LedgerService or migration change. AI architecture does not resolve this policy.

## 12. Test and release gates

First-release tests:
- Unit tests for query interpretation, response schema and refusal behavior.
- Contract tests for approved report services and provider adapters.
- Exact numeric comparison against authoritative report fixtures.
- Branch isolation and negative IDOR tests for users with different per-branch permissions.
- Currency separation, date-boundary, time-zone, empty-period and comparative-period tests.
- Prompt-injection cases in report labels/notes and retrieved content.
- Output schema validation, missing-source rejection and fabricated-number detection.
- Provider timeout, rate limit, quota exhaustion, malformed response and kill-switch tests.
- Cost/latency measurement under a defined pilot workload.
- Regression tests proving member registration, subscription sale, payment collection/refund, attendance and access are unaffected when AI is disabled or unavailable.

No pilot release until the evaluation dataset, data policy, provider review, cost ceiling, kill switch and operational owner are approved.

## 13. Traceability

Each use case must be traced as:
Requirement → Use case → Data classification/source → Module/service → API/UI (if needed) → Permission/branch scope → Tests → Metrics → Release approval → Operational evidence.

The first release is Management Assistant read-only. CRM, finance intelligence, autonomous actions, conversation persistence and additional AI domains remain future candidates and require separate decisions and acceptance gates.
