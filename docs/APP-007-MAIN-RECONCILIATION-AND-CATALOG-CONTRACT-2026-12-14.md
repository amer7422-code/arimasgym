# APP-007 — Main Reconciliation and Catalog Feature Contract

**Document ID:** APP-007-CAT-002  
**Status:** Draft implementation contract; runtime implementation is not included  
**Repository:** `amer7422-code/arimasgym`  
**Verified base:** `main @ 32d9a12d846f85aadb03dfb02171ae37fed525d4`  
**Reference proposal:** PR #172 (kept unchanged; based on older `main @ 97ba122133febdca19592998ee1c40845be97ee8`)  
**Change type:** Additive documentation only

## 1. Purpose

Reconcile the APP-007 work already proposed in PR #172 with the actual current `main` baseline, and define the first coherent implementation slice: Catalog, Product Identity, Hierarchical Categories, Barcode Management and Product Units of Measure.

This document does not claim that APP-007 runtime functionality exists. It does not authorize a Prisma schema change, migration, API/permission change, financial behavior, deployment or production operation.

## 2. Evidence labels

- **VERIFIED ON MAIN** — directly inspected in the exact baseline commit above.
- **OWNER-APPROVED REQUIREMENT** — a product decision explicitly accepted by the owner.
- **ENGINEERING PROPOSAL** — a suggested technical approach, not a product decision.
- **NEEDS OWNER DECISION** — implementation must wait for a decision on the stated behavior.
- **NOT IMPLEMENTED ON BASELINE** — not present in the inspected source/schema/module wiring.

## 3. Reconciled current baseline

### 3.1 Repository and runtime

**VERIFIED ON MAIN**
- The repository is a single-organization, multi-branch operational system; no SaaS tenant model is to be introduced.
- Backend is a NestJS modular monolith using Prisma and PostgreSQL.
- The active domain composition in `src/domain.modules.ts` includes Organization, Members, Subscriptions, Membership Policies, Finance, Attendance, Member App, Reports and Imports.
- Finance owns journal posting; `LedgerService` remains the only journal-writing path.
- The Prisma schema includes branch, identity, member, subscription, membership-policy, finance/invoice/payment, access, audit and outbox/inbox records.
- The inspected Prisma model inventory contains no Product, ProductCategory, ProductBarcode, ProductUnit, Warehouse, StockMovement, Supplier, PurchaseOrder or GoodsReceipt models.
- The inspected active module composition contains no Catalog, POS, Inventory, Suppliers or Procurement module.
- The checked-in API contract inventory contains no product, barcode, inventory, supplier or procurement routes.
- Therefore, Catalog and the rest of APP-007 remain planned work on this baseline. Existing invoice, payment, cash-session, audit and outbox foundations must be reused where their contracts apply; they are not permission to invent a parallel finance or event system.

### 3.2 Baseline CI status

**VERIFIED CI EVIDENCE**
- Latest inspected `main` run: GitHub Actions run **49168902310** (run number **1132**) on exact head `32d9a12d846f85aadb03dfb02171ae37fed525d4`.
- Overall conclusion: **failure**.
- Job: `build-test` (job ID `151254827487`).
- The recorded steps through frontend/backend dependency installation and audits, frontend typecheck/tests/build, Prisma validation/migration/schema parity, no-tenant check, lint, backend typecheck, OpenAPI verification, backend build, unit/integration tests, E2E tests and dashboard JavaScript syntax completed successfully.
- The failing step was **Run dashboard browser tests**. This is a pre-existing baseline failure, not an APP-007 failure.
- Do not treat the prior reported CI success on a different run/head as evidence that this exact baseline is green. APP-007 PR checks must be reported separately against their exact head SHA.

## 4. Owner-approved APP-007 decisions retained

The following are requirements, not optional engineering suggestions:

1. **Sales channels:** branch sales, online store and staff orders.
2. **Product pricing:** prices are configured by branch. Do not add multiple price lists, membership pricing or wholesale pricing unless separately approved.
3. **Branch-local product categories:** each branch maintains its own independent hierarchical parent/child category tree. Category records and parent-child relationships are scoped to one branch; do not impose shared organization-wide category identity.
4. **Units of measure:** provide a ready-made foundational list of common units of measure, and allow the owner to add new units. The owner may configure the applicable base, purchase and sale units per product, with product-specific conversion factors to that product's base unit. Do not assume universal pack/carton conversion values. The exact contents of the initial ready-made list remain to be specified.
5. **Branch-local product identity:** products may be created and maintained independently per branch. A product record in one branch is not required to be the same catalog identity as a similarly named or coded product in another branch. Do not impose organization-wide product identity or product-code uniqueness.
6. **Branch-local barcodes:** barcode assignments may be independent per branch. The same barcode value may be assigned in different branches without an organization-wide uniqueness conflict; duplicate assignments within the same branch must be prevented unless a separately approved business rule allows them.
7. **Barcode management:** barcode functionality is part of the product catalog scope. Barcode is optional per product, and a product may have multiple barcode assignments. The owner approved support for EAN-13, UPC-A, Code 128 and QR Code, plus the normalization and retirement/reuse rules recorded below. Barcode assignment supports both manual entry by an authorized user and on-demand system generation; generation is not automatic for every product. The exact generated value format and configuration controls remain to be designed.
8. **Optional product code:** Product Code is not a required product field. A product may be created, listed in the online store and sold without any product code. Do not block catalog creation, store listing or checkout because a product code is absent. Product Code is distinct from Barcode; neither requires the other. No automatic product-code generation or mandatory product-code workflow is approved.
9. **Moving Weighted Average:** the inventory costing method is approved. Detailed accounting posting and exceptional costing cases remain gated for a later Finance decision.
10. **Negative inventory:** prohibited across all sales channels; no owner/manager bypass.
11. **Supplier Management:** optional, controlled by owner settings; when enabled, supplier profiles, contact details, product association and price history, payment/credit terms, performance evaluation, activation/deactivation with retained history, procurement/invoice/return/payment links and role/branch permissions are in scope.
12. **Purchase Receiving:** optional; partial/multiple receiving, shortage/rejection, lot/expiry data and warehouse assignment are supported; stock increases only after approved receipt.
13. **Purchase Approval Levels & Limits:** optional. If enabled, OWNER retains final approval; branch managers create/submit requests; delegated approval levels and financial limits are configurable; staff cannot exceed assigned authority.
14. **Stocktaking & Physical Inventory:** optional; full/partial/surprise counts, timestamped cut-off/snapshot while normal movements continue, movement capture during counting, variance comparison, audit trail and authorized review/approval are required. Independent count-team separation is not a requirement.
15. **Inventory Adjustments:** optional.
16. **Digital Receipt Delivery:** optional. Delivery channels and additional delivery behavior are not selected in this contract.
17. **Cash Drawer Management:** optional and owner-configurable. Drawer/session opening and closing, opening float, cash in/out/deposit/withdrawal, expected-vs-actual balance, variance and audit links are in scope. Any journal posting must use the central Finance path.
18. **POS Sales Returns:** return policy is owner-configurable. The policy may configure time window, product condition, original-invoice/alternative verification, full/partial return, refund method, exchange, fees, approval permissions/limits, reason codes and restock/quarantine/disposal handling. Posted financial records remain immutable and all financial effects use the central Finance path.
19. **Discounts & Promotions:** combination rules are owner-configurable, including one-offer-only, compatible offer combinations or custom type/priority/discount-limit rules. Security, validation, limit enforcement and audit attribution are mandatory.
20. **Explicit exclusions:** Purchase Invoice Matching & Verification and Supplier Claims & Warranty Management remain excluded. Do not reintroduce them under another name.
21. **Global configurability principle:** business rules and optional capabilities should be owner-configurable unless a security, data-integrity or financial-safety invariant makes them non-disableable.
22. **POS initial UX direction:** provide a clear, fast in-gym point-of-sale screen. Show product categories as horizontal selectable tabs/buttons; selecting a category displays its products immediately, while product search remains available. Use visual product cards with images, names, prices and add-to-cart actions, alongside a clearly visible cart with quantity editing/removal, total and checkout actions. Treat the supplied screenshot as a UX reference, not a pixel-perfect implementation requirement. The same Catalog data should power the staff POS and the simple customer-app store; do not create a duplicate product catalogue. This is an approved UX direction only and does not authorize POS runtime, payment, inventory or financial implementation.
23. **Granular staff permissions for Store and POS:** permissions are independently configurable by action, rather than granting broad access to the entire Store or POS area. The approved action-level permission set includes viewing products; adding, editing and deleting products; managing categories; viewing orders; creating POS sales; applying discounts; and cancelling sales. A staff member must not see or perform an action for which they have not been granted permission. This approval records the product/UX requirement only; the exact role-to-permission assignments, approval limits, and sensitive authorization rules remain subject to a separate detailed design and explicit implementation approval.
24. **Independent product visibility by sales surface:** each product's availability/visibility in the in-gym staff POS and in the customer-app online store is controlled independently. A product may be available in the in-gym POS without being listed in the customer store, or listed in the customer store without being exposed in the staff POS, subject to the relevant branch, product, inventory and authorization rules. Hiding a product from a sales surface must not delete the product or its history. Out-of-stock display/hide behavior remains a separately configurable policy and is not decided here.
25. **Out-of-stock product presentation:** the owner-approved configurable behavior includes three options: (a) keep the product visible and label it “Out of stock”; (b) automatically hide it from the customer online store; or (c) keep it visible but prevent adding it to the cart until stock is available again. The applicable behavior may be configured by the owner as a general policy and/or per product, subject to a later detailed configuration design. This is a presentation and ordering-eligibility rule; it does not authorize negative inventory or bypass inventory availability checks.
26. **Product image management:** each product supports one primary image and multiple additional images; authorized users can preview images before saving, change their order, replace images, and remove images. The primary image is the product's main visual representation, while additional images provide supporting views. Image-management actions must respect product permissions and preserve the product record and its history; detailed storage, file validation, size limits, formats, and deletion/retention behavior remain subject to later technical design.

## 5. First delivery slice — Catalog and Product Identity

### 5.1 Included

- Branch-scoped product identity and lifecycle metadata; each branch may maintain independent product records. Product Code is optional and may be absent; a missing code must not block product creation, online-store listing or sale.
- Branch-scoped hierarchical product categories; each branch maintains its own category tree and parent-child relationships.
- Branch-scoped barcode records and lookup management for EAN-13, UPC-A, Code 128 and QR Code; barcode remains optional per product and multiple barcode assignments per product are supported. Both manual entry by authorized users and on-demand system generation are supported; generation is not automatic for every product. Uniqueness applies to active assignments within a branch, not globally across the organization. Normalize input by removing surrounding whitespace; preserve leading zeros for EAN-13/UPC-A; preserve Code 128 letter case; preserve QR Code payload content without semantic transformation. Validate each value according to its selected symbology. Unlinked barcode records are retained as retired/inactive history, never physically deleted; reuse is never automatic and requires a specifically authorized action with reason, actor and timestamp recorded.
- A ready-made foundational list of common units of measure, plus owner-created units.
- Product-specific selection of a base unit and additional purchase/sale units, with conversion factors to the product's base unit.
- Product-specific unit conversion validation and historical configuration traceability.
- Branch-specific product prices, consistent with the approved pricing decision.
- Server-side validation, auditability, authorization design, API contract and tests when implementation is separately approved.

### 5.2 Excluded from this slice

- Stock balances, stock movements, warehouses/locations, lots, expiry and FEFO.
- Inventory valuation, COGS and any journal posting.
- Supplier/procurement workflows and goods receiving.
- POS checkout, online checkout, staff orders, invoices, payments, cash drawer and returns.
- Label/printer integration unless separately specified and accepted.
- Offline sales, external marketplace integrations and AI automation.

These are downstream APP-007 slices and must consume the catalog contract rather than create a second product registry.

## 6. Proposed ownership and boundaries

**ENGINEERING PROPOSAL**
- A future `CatalogModule` owns Product, ProductCategory, ProductBarcode and ProductUnit configuration. It should expose a foundational unit list and owner-managed custom units, then allow each product to select its own base, purchase and sale units.
- Product identity is branch-scoped: each Product belongs to one branch context and may exist independently of a similarly named/coded product in another branch. Do not impose organization-wide uniqueness for product identity or product code.
- Active barcode assignment is branch-scoped and unique within its branch context; the same barcode value may be assigned independently in another branch. A product may have multiple barcode assignments, and barcode is not mandatory. Authorized users may enter barcode values manually, or request on-demand system generation; do not generate a barcode automatically for every product. The approved symbologies are EAN-13, UPC-A, Code 128 and QR Code. Normalize input by removing surrounding whitespace; preserve leading zeros for EAN-13/UPC-A; preserve Code 128 letter case; preserve QR Code payload content without semantic transformation; validate according to the selected symbology. When unlinked, retain the assignment as retired/inactive history rather than deleting it. Reuse is never automatic; it requires a specifically authorized action and recorded reason, actor and timestamp. The schema/API must safely enforce uniqueness among active assignments within a branch under concurrent writes while retaining historical retired assignments.
- Branch-specific product price remains associated with the branch-local product; do not add a global product master as a hidden prerequisite.
- Category identity and hierarchy are branch-scoped; do not share category records across branches or allow cross-branch parent-child relationships.
- Inventory owns stock balances, movements, lots, locations, stocktakes and valuation facts.
- POS owns sale/cart lifecycle and invokes Inventory and Finance contracts; it must not write their tables directly.
- Procurement owns purchase requests/orders/receipt workflow; accepted receiving must invoke Inventory's receipt-posting contract.
- Suppliers owns supplier master data if/when the optional capability is enabled.
- Finance alone owns journal records and posting through `LedgerService`.

No cross-domain direct Prisma writes. No second ledger. No SaaS tenant/control-plane model.

## 7. Decisions deliberately not inferred

The following decisions remain unresolved and must be handled in the relevant feature design:

1. **Resolved — product identity:** product records may be independent per branch; do not impose organization-wide product identity or product-code uniqueness.
2. **Resolved — barcode scope:** barcode assignments may be independent per branch; enforce uniqueness within a branch while allowing the same value in different branches.
3. **Resolved — category scope:** categories and their hierarchies are independent per branch; prevent cross-branch parent-child relationships.
4. **Resolved — supported barcode symbologies and approved normalization:** EAN-13, UPC-A, Code 128 and QR Code are approved. Remove surrounding input whitespace; preserve leading zeros for EAN-13/UPC-A; preserve Code 128 case; preserve QR Code payload content without semantic transformation; validate according to the selected symbology. The exact QR scanner/input-boundary treatment of whitespace must be specified so payload data is not accidentally altered.
5. **Resolved — barcode retirement/reuse:** when unlinked from a product, retain the barcode record as retired/inactive history; never physically delete it and never automatically reuse it. Reuse requires a specifically authorized action with a recorded reason, actor and timestamp. Active assignments must remain unique within a branch; retired history is retained without blocking an explicitly authorized later reuse.
6. **Resolved — barcode assignment methods:** both authorized manual entry and on-demand system generation are approved; automatic generation for every product is not required. The exact generated value format, owner configuration controls and allocation algorithm remain unresolved.
7. **Resolved — optional product code:** Product Code may be absent. Products can be created, listed in the online store and sold without a code; code absence must not block any of those workflows. Product Code is distinct from Barcode, and neither requires the other. Automatic product-code generation is not approved. If a future workflow needs product codes, its entry, uniqueness and format rules require a separate decision.
8. **Resolved in principle — unit catalogue:** provide a ready-made foundational list of common units and allow the owner to add units; the owner configures units per product and conversion factors to that product's base unit. Still unresolved: the exact initial unit vocabulary, unit dimensions, allowed fractional quantities, decimal precision/rounding and whether conversion paths are direct-to-base only.
9. Product lifecycle states and which transitions are permitted.
10. Branch-price currency, effective dates, fallback behavior and who may change a branch price.
11. The role/permission matrix for product creation, category management, barcode operations, unit configuration and price changes.
12. Whether label layout/printing is part of the initial catalog release or a later optional capability.

No default is to be invented for unresolved decisions. A design proposal may be submitted for owner approval before implementation.

## 8. Implementation safety gates

- The current PR is documentation-only. No Prisma schema, migration, runtime API, permission registry, authentication/access-control, financial posting or production configuration is changed here.
- Any Prisma migration requires separate explicit owner approval before implementation, even if it targets a development or test environment. Production migration requires additional production authorization.
- Any design or implementation affecting money, invoices, payments, refunds, ledger entries or financial policy requires separate explicit owner approval.
- Authentication, authorization, branch access, personal data and other sensitive security behavior require separate explicit owner approval before implementation.
- CI may run automatically because this branch commit is explicitly authorized. Do not manually dispatch workflows.
- Do not merge this PR until exact-head review and required CI evidence are available. This PR is a Draft and does not authorize deployment or production work.

## 9. Relationship to PR #172

PR #172 remains unchanged and open as a historical planning/reference proposal. Its base is `97ba122133febdca19592998ee1c40845be97ee8`, which predates the current baseline. This document does not retarget, edit, close or merge PR #172.

Use PR #172 for traceability and to identify proposed details worth reviewing. Re-verify every source fact against the current main baseline and every product decision against the owner's explicit approvals before implementation.

## 10. Next acceptance gate

Before any Catalog runtime implementation:
1. Review this reconciled contract against owner-approved decisions.
2. Resolve only the blocking catalog-specific decisions in Section 7.
3. Obtain explicit owner approval for the proposed Prisma schema/migration scope.
4. Produce a migration/API/permission/audit/test design based on the current code and module conventions.
5. Implement the coherent catalog slice on a fresh branch from then-current `main`, with the approved migration, OpenAPI, backend validation, branch/role enforcement, audit and tests.
6. Review and verify the exact PR head and its CI independently of the pre-existing main browser-test failure.

**Disposition:** reconciled planning/contract artifact only. Catalog and APP-007 runtime features remain NOT IMPLEMENTED on the inspected main baseline.
