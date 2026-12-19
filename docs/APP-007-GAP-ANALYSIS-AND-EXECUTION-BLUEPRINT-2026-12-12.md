# APP-007 — POS & Inventory Gap Analysis and Execution Blueprint

**Status:** Draft engineering blueprint; product scope reflects owner-approved decisions recorded through 2026-12-12.  
**Repository:** `amer7422-code/arimasgym`  
**Baseline branch:** `main`  
**Baseline commit:** `97ba122133febdca19592998ee1c40845be97ee8`  
**Change type:** Documentation only. No runtime, Prisma schema, migration, API, permission, financial posting, deployment, or production change is authorized by this document.

## 1. Purpose and evidence rules

This document converts the approved APP-007 product scope into an implementation sequence and traceability plan. It is not evidence that the planned capabilities already exist.

Use these evidence labels in all follow-up work:

- **VERIFIED SOURCE FACT** — directly present in the reviewed baseline code, schema, tests, or canonical docs.
- **OWNER-APPROVED REQUIREMENT** — explicitly approved product behavior.
- **ENGINEERING PROPOSAL** — a proposed implementation shape that still requires a feature-level design review.
- **NEEDS VERIFICATION** — evidence is incomplete or requires migration, test, runtime, or deeper source inspection.
- **NOT IMPLEMENTED IN BASELINE** — not found in the reviewed main baseline; re-check before implementation because main may advance.

Source-of-truth order remains: implementation > schema/migrations > tests/CI > API contracts/docs > architecture decisions > requirements > external references. Product decisions in this document do not override later verified implementation facts.

## 2. Baseline findings

### 2.1 Verified source facts

At baseline commit `97ba122133febdca19592998ee1c40845be97ee8`:

- The application is a NestJS modular monolith using Prisma and PostgreSQL.
- The current module composition includes Auth, Organization, Members/CRM, Subscriptions, Finance, Attendance, Member App, Reports and Imports.
- `prisma/schema.prisma` contains current organization, identity, member, subscription, finance, access, audit and event models. It contains no product, stock, warehouse, supplier, purchase order, goods receipt, batch, barcode or inventory movement model.
- `src/domain.modules.ts` contains no POS, Inventory or Procurement module.
- The feature catalog and requirements traceability classify POS product sales and suppliers/purchase orders as planned, with no POS API or supplier/procurement API in the baseline.
- The finance module owns the journal. `LedgerService` is the only journal posting path.
- Existing branch authorization is enforced server-side; branch scope is not merely a frontend filter.
- The repository represents one organization with multiple branches; do not add `tenant_id` or SaaS control-plane concepts to this operational core.
- The existing transactional Outbox/ConsumerInbox foundation and AuditLog infrastructure are available, but APP-007 event producers and consumers must be designed and tested explicitly.

### 2.2 Baseline status summary

| Capability | Baseline status | Evidence basis |
|---|---|---|
| POS product sales | NOT IMPLEMENTED IN BASELINE | No POS module, route, permission, product/order schema or POS tests |
| Inventory and stock ledger | NOT IMPLEMENTED IN BASELINE | No inventory models or module |
| Warehouses / storage locations | NOT IMPLEMENTED IN BASELINE | No warehouse/location models |
| Lots, expiry and FEFO | NOT IMPLEMENTED IN BASELINE | No batch/expiry models or FEFO service |
| Inventory costing / COGS | NOT IMPLEMENTED IN BASELINE | No inventory valuation models or posting workflow |
| Suppliers / supplier performance | NOT IMPLEMENTED IN BASELINE | No supplier model or procurement API |
| Purchase requests / orders | NOT IMPLEMENTED IN BASELINE | No procurement schema, API or UI |
| Receiving / goods inspection | NOT IMPLEMENTED IN BASELINE | No receipt or inspection workflow |
| Barcode / labels | NOT IMPLEMENTED IN BASELINE | No barcode domain or UI |
| Stock alerts / replenishment | NOT IMPLEMENTED IN BASELINE | No reorder policy or alert workflow |
| Inventory analytics | NOT IMPLEMENTED IN BASELINE | No inventory-specific reports |
| POS ↔ inventory integration | NOT IMPLEMENTED IN BASELINE | No POS or inventory transaction workflow |

This is a source-baseline finding, not a claim that no work exists on any unmerged branch. Before each implementation slice, inspect relevant branches, all open PRs, stacked dependencies, and the latest main commit.

## 3. Approved APP-007 scope

The following are **OWNER-APPROVED REQUIREMENTS**. Detailed feature contracts, schema, endpoints, permissions and acceptance tests remain to be specified before coding.

### 3.1 Product catalogue and stock foundations

- Product records and product classification suitable for gym retail operations.
- Stable internal product identity independent of barcode.
- Multiple warehouses within a branch and storage locations within each warehouse.
- Quantity visibility and operations scoped by branch, warehouse and storage location.
- Product storage-location assignment and stocktake by warehouse/location.
- Lot/batch and expiry tracking by location where the product requires it.
- FEFO issue policy for expiry-controlled stock; expired lots are automatically unavailable for sale.
- No negative stock.
- Preserve the historical movement record; corrections use explicit compensating movements, not silent edits.

### 3.2 Inventory valuation and costing

- Moving Weighted Average is the approved valuation method.
- Recalculate valuation from accepted inventory movements using decimal-safe arithmetic.
- Support cost continuity for receipts, customer returns, supplier returns, adjustments and approved stock movements.
- Calculate Cost of Goods Sold (COGS) for completed sales.
- Keep stock valuation and accounting journal posting conceptually distinct: inventory domain calculates the source facts; Finance owns journal posting through `LedgerService`.
- Define currency, rounding, cost layers/snapshots and backdated-movement policy in the detailed costing contract before implementation. No silent currency conversion.

### 3.3 Supplier management and performance

- Supplier profiles, product-category classification, contacts and addresses.
- Payment and credit terms as supplier reference data.
- Supplier-linked purchase and receipt history.
- Quality and on-time delivery scoring, complaints/notes and supplier comparison reports.
- Authorized supplier suspension/reactivation.
- Supplier scoring or suspension must not rewrite historic receipts, purchases, stock movements or financial transactions.

### 3.4 Barcode and labels

- Generate a barcode or register an existing barcode.
- Support EAN-13, Code 128 and QR.
- Enforce uniqueness according to the approved product/barcode identity rules.
- Print product labels with name, price and barcode; support lot/expiry and warehouse/location labels where relevant.
- Scan at sale, receiving, stock transfer and stocktake.
- Support USB/Bluetooth scanners and phone camera scanning.
- Retain barcode change history and historical transaction links. Barcode is not the immutable internal product ID.

### 3.5 Stock alerts and replenishment

- Minimum, maximum and reorder-point settings.
- Low-stock, out-of-stock and near-expiry alerts.
- Suggested reorder quantities informed by sales and consumption rates.
- Suggested supplier and future stock/need reports.
- System may create a purchase request draft/suggestion, but must not approve or issue a purchase order automatically.

### 3.6 Inventory reporting and analytics

- Stock movement, turnover, valuation, slow/dead stock, damage/waste and variance reports.
- Lot/expiry reporting.
- Comparisons across branches, warehouses and storage locations.
- Sales/consumption analysis and forecasted demand.
- Clearly distinguish actual recorded facts from estimates/forecasts.
- Reports must be read-only and must not mutate stock balances or financial journals.

### 3.7 POS and inventory integration

- Every completed product sale is linked to the actual stock location selected for the branch.
- Deduct stock only at the defined confirmed-sale transition.
- Prevent sales beyond available stock.
- Apply FEFO for expiry-controlled items.
- Sale cancellation produces a traceable reversing stock movement.
- Customer returns require condition inspection before returned units become sellable stock.
- Synchronize balances idempotently; repeated requests must not duplicate movements.
- COGS / inventory financial effects use the central `LedgerService`.
- Preserve links among sale, product, lot, warehouse/location, stock movement and financial source transaction.
- No negative stock; no deletion of historical movements.

### 3.8 Purchase requests, purchase orders and receiving

- Branch manager can submit a purchase request with products, quantities, budget category, justification and attachments.
- Link each request to the approved branch purchase budget and configured category; validate limits and available budget.
- Requester cannot approve their own request.
- Support approve, reject and return-for-edit with actor-attributed history.
- Create an official purchase order only after approval; send it to supplier and record supplier confirmation.
- Track order through partial/full receipt or cancellation.
- Support multiple partial receipts against one order.
- Link each receipt to its originating purchase order; show ordered, accepted, rejected and outstanding quantities.
- Inspect quality and condition; classify accepted/rejected goods and record shortages, overages, damage and nonconformance.
- Capture lot, production and expiry details when relevant.
- Only accepted quantities enter sellable stock. Rejected goods remain excluded from sellable availability.
- Do not exceed ordered quantities without a documented authorized exception.
- Do not close an order until outstanding quantities are received, cancelled or otherwise formally resolved.
- A purchase order is not proof of receipt and does not by itself create a journal entry.

### 3.9 Explicit scope exclusions and retained prior decisions

- **Purchase Invoice Matching & Verification is excluded** from the current APP-007 scope. Do not create a separate phase or add its ten proposed requirements.
- **Supplier Claims & Warranty Management is excluded** from the current APP-007 scope.
- **Inventory Operations & Stock Transfers is not a separate phase**. This does not cancel already approved multi-warehouse/location requirements or previously approved stock transfer capabilities and controls. Implement only the transfer behavior already required by those approved decisions; do not expand it into a new standalone feature scope without approval.
- No second ledger, duplicate finance service, or SaaS tenant/control-plane model.
- The excluded invoice matching workflow must not be reintroduced under another name.

## 4. Proposed domain ownership and module boundaries

The following is an **ENGINEERING PROPOSAL**, not an existing code structure. Keep the modular monolith and one PostgreSQL database. Do not create microservices for APP-007.

| Proposed module | Owns | Must not own |
|---|---|---|
| CatalogModule | Product identity, categories, product attributes, barcode registry | Stock balances, finance journal |
| InventoryModule | Warehouses, locations, lots, stock movements, stock availability, stocktake, FEFO, valuation facts | POS order lifecycle, journal rows |
| ProcurementModule | Purchase requests, approval workflow, purchase orders, receipts, inspection outcomes | Supplier master ownership, journal rows |
| SuppliersModule | Supplier profile, terms, classification, performance observations | Purchase order/receipt ownership |
| PosModule | Sales cart/order lifecycle, sale confirmation, cancellation, customer return workflow | Direct stock table writes, journal rows |
| InventoryReportingModule (or Reports domain extension) | Read models and inventory reports | Mutating stock or finance data |

Boundary rules:

1. Each module is the sole writer of its owned tables.
2. Cross-domain writes go through exported application services / explicit commands, not direct Prisma writes into another module's tables.
3. POS requests inventory reservation/issue through Inventory application contracts; it never edits inventory tables directly.
4. Procurement records receipts through Inventory receipt-posting contracts after inspection decisions are finalized.
5. Inventory asks Finance to post approved journal effects through the exported `LedgerService`; Inventory must never create `JournalEntry` or `JournalLine` directly.
6. Supplier history and scorecards are derived from immutable source purchase/receipt/quality events, not manually fabricated totals.
7. Read projections may combine domains but must declare their source and freshness.

## 5. Proposed conceptual data model

These are candidate aggregates only; exact model names, fields, constraints and ownership require feature-level design and migration review.

| Aggregate / record | Candidate responsibility | Owner |
|---|---|---|
| Product, ProductCategory | Product identity, sellable attributes, tracking flags | Catalog |
| ProductBarcode | Unique barcode, type, active/history metadata | Catalog |
| Warehouse, StorageLocation | Branch-owned storage hierarchy | Inventory |
| StockLot | Product lot, expiry/production metadata, location | Inventory |
| StockMovement | Immutable source of stock changes, references, reason and actor | Inventory |
| StockBalance / StockPosition | Derived or transactionally maintained quantity by product/location/lot | Inventory |
| Stocktake, StocktakeLine | Count sessions and approved variances | Inventory |
| InventoryCostSnapshot | Moving weighted average and valuation trace | Inventory |
| Supplier, SupplierCategory, SupplierScoreObservation | Supplier master and evidence-based performance | Suppliers |
| PurchaseRequest, PurchaseRequestLine, ApprovalStep | Request and approval history | Procurement |
| PurchaseOrder, PurchaseOrderLine | Approved supplier order and ordered quantities | Procurement |
| GoodsReceipt, GoodsReceiptLine, InspectionRecord | Partial receipts, accepted/rejected quantities and inspection evidence | Procurement |
| PosSale, PosSaleLine, PosReturn | Sale/cancel/return source records | POS |
| ReorderPolicy, StockAlert | Thresholds and alert lifecycle | Inventory |
| InventoryReportSnapshot (optional) | Bounded read model if query scale requires it | Reporting |

Required schema invariants to design and test:

- Branch ownership on every branch-scoped business record; warehouse/location hierarchy cannot cross branches.
- Foreign keys and restrictive delete behavior for historical business records.
- Unique barcode constraints (including normalization and active/inactive policy).
- Unique idempotency keys for externally retried commands.
- Lot/expiry tracking enforced for products configured to require it.
- Atomic stock movement and balance updates with concurrency control.
- No sellable availability from expired, rejected, quarantined or otherwise blocked stock.
- Decimal-safe quantity and monetary fields with explicit precision/scale and currency.
- Append-only posted movement history; corrections through compensating movements.
- Deterministic source references linking POS/procurement commands to stock movements and ledger entries.

## 6. API, permission and UI crosswalk — proposal

No endpoint or permission below is asserted to exist today. Exact routes, DTOs, status codes and response schemas must be added to OpenAPI and verified by CI in the implementation PR that introduces them.

| Domain | Candidate API surface | Candidate permission family | Candidate staff workspace |
|---|---|---|---|
| Catalog | products, categories, barcodes, label print data | `product.read/manage`, `barcode.manage` | Products |
| Inventory | warehouses, locations, balances, lots, movements, stocktakes, adjustments | `inventory.read`, `inventory.manage`, `stocktake.manage` | Inventory |
| Suppliers | suppliers, terms, scorecards, supplier history | `supplier.read/manage` | Suppliers |
| Procurement | purchase requests, approvals, purchase orders, receipts, inspections | `purchase.request`, `purchase.approve`, `purchase.order`, `purchase.receive`, `purchase.inspect` | Purchasing & Receiving |
| POS | sales, confirm, cancel, returns | `pos.sell`, `pos.cancel`, `pos.return` | POS |
| Reporting | inventory valuation, movement, expiry, turnover and replenishment reports | `inventory.report` | Inventory Reports |

Permission design requirements:

- Extend the existing fixed role-to-permission model deliberately; do not introduce custom roles by implication.
- Preserve branch-specific grants and server-side branch narrowing.
- OWNER has organization-wide scope according to existing policy.
- BRANCH_MANAGER can request purchases but cannot self-approve.
- Reception/cashier access to POS must not imply inventory adjustment or purchase approval.
- Receiving, inspection, stock adjustment, purchase approval and financial review must be separable permissions.
- Sensitive supplier terms, cost data and valuation reports need explicit visibility decisions.
- Every route must have a permission classification, branch-scope rule, OpenAPI contract and negative authorization tests.

UI principle: add navigation only when the underlying API and end-to-end workflow are real. Reuse the existing React staff shell, design system, branch context, RTL/LTR support and permission-filtered navigation; do not create a second dashboard shell.

## 7. Event, audit and financial integrity

### 7.1 Audit

Every consequential command must record actor, branch, timestamp, entity/source reference, reason where applicable, and before/after values where meaningful. Never delete audit history. Ensure audit write and business mutation share a transaction where the existing AuditService contract requires it.

Minimum auditable actions include product/barcode changes, supplier profile/terms/status changes, budget-linked purchase request decisions, purchase order issue/cancellation, receipt and inspection decisions, stock adjustments/stocktakes, transfers, POS sale/cancel/return, and permission-sensitive report exports.

### 7.2 Outbox and idempotency

Use the existing transactional Outbox pattern only for concrete downstream consumers. Candidate versioned events include product lifecycle, supplier changes, purchase request/approval/order lifecycle, goods receipt posted, stock movement posted, stock threshold reached, POS sale completed/cancelled/returned and inventory valuation changed.

For each producer, write the domain mutation, audit record and outbox event in the same database transaction. Consumers must deduplicate through the existing inbox pattern. Do not emit broad events without an identified consumer and contract. Commands that may be retried must be idempotent.

### 7.3 Finance

- `LedgerService` remains the only journal writer.
- No inventory-owned journal tables or second ledger.
- Moving Weighted Average and COGS calculations must be deterministic and reproducible from source movements.
- Financial effects must be posted once, atomically with the relevant business state or through an explicitly designed reliable posting workflow.
- Never rewrite posted journal entries; corrections use reversal/credit-note mechanisms supported by Finance.
- Purchase order issue alone creates no journal entry.
- Purchase invoice matching/verification remains excluded.
- **NEEDS FEATURE-LEVEL ACCOUNTING DECISION:** exact posting points/accounts for accepted goods receipt, supplier liability, supplier return, purchase discounts, landed costs, write-offs and tax must be specified with Finance before implementing any such posting. Do not infer invoice verification or invent a payable from a purchase order.
- No silent FX conversion; branch currency and transaction currency rules must be explicit.

## 8. Dependency-ordered delivery plan

This is the proposed execution order. Each slice requires an approved feature specification and acceptance gate before code changes.

| Order | Slice | Depends on | Exit gate |
|---:|---|---|---|
| 0 | Re-baseline main, branches, open PR dependency graph, current CI and source maps | None | Exact SHA and conflicting/stacked work recorded |
| 1 | APP-007 domain contracts, product/stock vocabulary, branch and location invariants | 0 | Domain ownership, state machines and invariants reviewed |
| 2 | Catalog + barcode identity | 1 | Product CRUD, unique barcode and audit tests pass |
| 3 | Warehouse/location + immutable stock movement foundation | 1, 2 | Atomic movement, branch isolation, idempotency and no-negative-stock tests pass |
| 4 | Lots, expiry, quarantine and FEFO | 3 | Expired/rejected lots unavailable; FEFO deterministic tests pass |
| 5 | Inventory costing and valuation snapshots | 3, 4 | Moving weighted average reproducible; decimal and rounding tests pass |
| 6 | Supplier master and evidence-based performance | 1 | Supplier permissions, history and scoring evidence tests pass |
| 7 | Purchase request, budget checks, approvals and purchase orders | 1, 2, 6 | No self-approval; budget and state-transition tests pass |
| 8 | Goods receipt, inspection and inventory posting | 3, 4, 5, 7 | Partial receipts, exceptions, lot capture and accepted-only availability pass |
| 9 | POS sale, cancellation and customer returns | 2, 3, 4, 5 | Sale/stock/COGS atomicity or reliable posting, idempotency and FEFO pass |
| 10 | Stock alerts and replenishment suggestions | 3, 4, 6, 7, 8 | Alerts accurate; suggestions never self-approve/order |
| 11 | Inventory reports and analytics | 3, 4, 5, 6, 8, 9 | Reconciles to source records; forecasts labeled; read-only tests pass |
| 12 | Cross-domain hardening and release acceptance | 2–11 | Security, concurrency, audit, reconciliation, CI and operational runbook pass |

Do not start a dependent slice while its prerequisite invariants are unresolved. Parallel work is allowed only where module ownership and API contracts are stable and the branch/PR graph is explicitly coordinated.

## 9. Feature acceptance gates

Every APP-007 feature must include:

1. Product behavior and out-of-scope statements.
2. State machine and allowed transitions.
3. Data ownership and migration/backfill plan.
4. API request/response/error contracts in OpenAPI.
5. Role × permission × branch-scope matrix.
6. UI screens, actions, empty/loading/error/denied states.
7. Audit event specification.
8. Outbox events and named consumers, if needed.
9. Financial impact and `LedgerService` posting contract, or explicit no-posting rationale.
10. Idempotency and concurrency strategy.
11. Unit, PostgreSQL integration, E2E, browser and regression tests as applicable.
12. Acceptance examples and measurable exit criteria.
13. Rollback/forward-recovery and operational observability.
14. Documentation and traceability updates.

### Cross-cutting test scenarios

- Two staff users concurrently sell the final available unit: at most one sale succeeds.
- A retried sale/receipt/stock adjustment request cannot duplicate movements or journal effects.
- A user cannot read or mutate another branch's warehouse, supplier purchase or stock record by guessing IDs.
- A branch manager cannot approve their own purchase request.
- Rejected, quarantined, expired or recalled lots cannot be sold.
- FEFO chooses the earliest eligible expiry lot, not merely the oldest receipt.
- Partial receipts never make outstanding quantities appear received.
- Over-receipt requires an explicit authorized exception.
- Return inspection controls whether goods return to sellable stock.
- Moving weighted average and COGS reconcile from immutable movement history.
- Ledger failure cannot leave an untraceable partial financial/stock state.
- Reports reconcile with source movements and distinguish actuals from forecasts.
- Audit/outbox writes roll back with the source transaction when required.
- Currency mismatch is rejected unless an explicit approved FX workflow exists.

## 10. Repository change and PR governance

- Do not edit or replace canonical maps such as `ARCHITECTURE.md`, `DATABASE-RELATIONSHIP-MAP.md`, `DOMAIN-RELATIONSHIP-MAP.md`, `API-CONTRACT-CATALOG.md`, `RBAC-PERMISSION-MATRIX.md`, `FINANCIAL-ARCHITECTURE.md`, `MASTER-FEATURE-CATALOG.md` or the current UI-00 blueprint as part of this planning slice.
- This document is additive. Once reviewed, update canonical maps in coordinated, source-aligned PRs rather than creating competing maps.
- Inspect and preserve all open PRs and stacked bases. Do not retarget, close, merge or rewrite unrelated PRs to make APP-007 convenient.
- Re-check main and relevant branches immediately before each implementation PR. Never assume an old baseline remains current.
- Every implementation PR updates schema, migrations, module wiring, OpenAPI, permissions, tests and relevant canonical documentation together.
- Run CI after authorized changes; do not report success based on a previous run or an unmerged branch.

## 11. Open design decisions — block implementation until resolved

These are not silently decided by this blueprint:

1. Product variants, units of measure, pack sizes and conversion precision.
2. Whether the same SKU may have different barcodes and how inactive/retired barcode reuse is handled.
3. Whether stock reservations are required before POS confirmation, and their expiry/release policy.
4. Exact warehouse/location defaulting and stock issue selection rules.
5. Lot-level customer return policy and quarantine/reinspection states.
6. Moving weighted average treatment for returns, supplier returns, backdated receipts, landed costs and negative corrections (negative stock itself remains prohibited).
7. Accounting chart mapping and posting timing for COGS, inventory asset, accepted receipts, supplier returns, write-offs and tax.
8. Budget reservation timing: request submission, approval or PO issue; release on rejection/cancellation.
9. Purchase approval thresholds and exception authority.
10. Supplier score formula, weighting, sample-size threshold and dispute/correction policy.
11. Alert channels, deduplication, quiet periods and acknowledgement/escalation behavior.
12. Label layouts, printer support and barcode normalization/check-digit policy.
13. Whether stock reports are computed live or materialized, and freshness SLA.
14. Offline POS behavior, if any; do not promise offline sale until conflict-safe stock and payment semantics are specified.

## 12. Immediate next actions

1. Reconfirm the current `main` SHA and inspect open PRs/branches before any follow-up work.
2. Review this blueprint against owner-approved APP-007 decisions and resolve the blocking design decisions.
3. Produce the first feature-level contract for **Catalog + Barcode Identity** and **Inventory Movement Foundation**; keep them separate if their acceptance gates or owners differ.
4. Only after feature approval, implement in a dedicated branch with migration, API, permission, audit, tests and docs.
5. Keep all excluded scopes excluded unless the owner explicitly changes the decision.

**Current disposition:** planning artifact only. No APP-007 runtime feature is declared implemented by this document.
