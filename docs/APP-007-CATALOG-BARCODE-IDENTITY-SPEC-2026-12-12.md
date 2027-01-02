# APP-007 — Catalog & Barcode Identity Feature Specification

**Document ID:** APP-007-CAT-001  
**Status:** Draft for owner review; no implementation authorized  
**Repository:** `amer7422-code/arimasgym`  
**Baseline:** `main @ 97ba122133febdca19592998ee1c40845be97ee8`  
**Parent planning document:** `docs/APP-007-GAP-ANALYSIS-AND-EXECUTION-BLUEPRINT-2026-12-12.md`  
**Change type:** Additive documentation only

## 1. Purpose and boundaries

Define the first APP-007 product-catalog slice: stable product identity, classification, product-specific units and conversions, and optional multiple barcode identities. This is a feature contract, not evidence of implementation.

The slice prepares product identity for later Inventory, Procurement, POS, lot/expiry, valuation and reporting workflows. It does not implement those workflows.

### 1.1 Evidence labels

- **VERIFIED SOURCE FACT:** present in the stated repository baseline.
- **OWNER-APPROVED REQUIREMENT:** explicitly accepted by the owner.
- **ENGINEERING PROPOSAL:** recommended contract requiring review where marked.
- **DECISION REQUIRED:** must be resolved before the affected implementation work.
- **NOT IMPLEMENTED IN BASELINE:** not found in the stated baseline; recheck before coding.

### 1.2 Non-goals

This slice does not implement stock balances or movements, warehouses or locations, stocktakes, lot/expiry/FEFO, purchase orders/receiving, suppliers, POS sales/returns, inventory costing, accounting postings, replenishment, AI workflows, or device integrations. It does not add a second ledger, tenant model, microservice, or parallel product registry.

Purchase Invoice Matching & Verification and Supplier Claims & Warranty Management remain excluded from APP-007. Inventory transfers remain governed only by the previously approved requirements; they are not expanded into a separate feature here.

## 2. Current-state evidence

At baseline `97ba122133febdca19592998ee1c40845be97ee8`, the APP-007 gap blueprint records that the Prisma schema and active module composition do not contain product/catalog/barcode/inventory implementation. The current `MASTER-FEATURE-CATALOG.md` and `DOMAIN-RELATIONSHIP-MAP.md` are older planning references and must be reconciled against the current baseline before any canonical-document status is changed.

**NOT IMPLEMENTED IN BASELINE:** No production CatalogModule, Product model, ProductBarcode registry, product API, barcode scanner workflow or product-label workflow is claimed by this specification.

## 3. Approved product behavior

The following are retained as owner-approved requirements and must not be silently narrowed:

1. A product can be created without any barcode.
2. A barcode may be added to an existing product later.
3. An internal barcode is optional.
4. A product may have multiple barcode identities, including supplier/original barcodes and an optional internal barcode.
5. A barcode must not identify two different products. Duplicate registration must be rejected.
6. Search must support product name and internal product code; barcode lookup is an additional lookup path.
7. Barcode support includes EAN-13, UPC, Code 128 and QR.
8. Missing internal barcodes may be generated when explicitly requested by an authorized user; generation must not make barcode mandatory for product creation.
9. Product identity remains stable when price or other editable descriptive fields change.
10. A retired/deactivated barcode must not be silently reassigned to another product or reused.
11. Product labels must support printing and reprinting, including product name, price and barcode. Label dimensions/layouts and printer compatibility require their own acceptance tests.
12. Approved units include piece, package, carton, gram, kilogram and liter.
13. Each stock-tracked product has a defined base inventory unit. Purchase and sale units may differ from that base unit.
14. Conversion factors are configured per product. For example, one carton may contain 12 packages; this is an example of a product-specific conversion, not a universal conversion rule.
15. Mixed-unit purchase/sale is supported only when a valid conversion path is configured for that product.
16. Invalid or dimensionally incompatible conversions are rejected. Fractions are supported where the product/unit configuration permits them.
17. Stock quantity and cost precision must preserve conversion accuracy; the UI and documents show the unit used.
18. Unit/conversion changes are audited and must not rewrite historical transaction quantities or unit snapshots.

## 4. Proposed ownership and conceptual model

**ENGINEERING PROPOSAL:** Keep a single organization-wide product identity registry, owned by a future `CatalogModule`. Branch-level availability, pricing and purchasing rules must be separate records owned by the appropriate future domain rather than duplicating Product per branch.

Candidate records (names are conceptual; no Prisma schema is authorized yet):

| Record | Responsibility | Owner |
|---|---|---|
| Product | Stable internal identity, name, internal code, category, description and lifecycle state | Catalog |
| ProductCategory | Product classification and parent/child grouping if required | Catalog |
| ProductBarcode | One barcode value and its type, provenance, status and product link | Catalog |
| UnitOfMeasure | Controlled unit definitions and dimension/type | Shared catalog reference or Catalog |
| ProductUnit | Product-specific purchase/sale/stock unit configuration and conversion to base unit | Catalog |
| ProductUnitConversionHistory | Auditable effective-dated conversion changes | Catalog / Audit contract |

### 4.1 Product identity

- A database-generated immutable identifier is the authoritative internal identity. It is not a barcode and is not displayed as a substitute for a human-readable internal code.
- An internal product code is searchable and unique within the agreed organization scope.
- Product name is required and searchable; name is not a unique identity key.
- Product records referenced by transactions must not be hard-deleted. Retirement/deactivation is preferred and historical references remain resolvable.
- A price change, category change, name correction or barcode change must not create a new product identity.
- Historical documents and transactions must retain the product name/code/unit/price snapshots required to explain what was sold or received at that time.

### 4.2 Product lifecycle

**ENGINEERING PROPOSAL:**
- `DRAFT`: incomplete record, not selectable for sale/purchase.
- `ACTIVE`: selectable by downstream workflows subject to branch availability and permissions.
- `INACTIVE`: unavailable for new operational use; historical references remain visible.
- `ARCHIVED`: retained for historical lookup and audit; no new operational use.

State transitions must be permission-gated and audited. The exact transition policy and whether DRAFT is necessary are review items.

### 4.3 Barcode identity and lifecycle

Each barcode record is attached to exactly one Product and includes, at minimum:

- immutable barcode-record ID;
- product ID;
- symbology/type: EAN-13, UPC, Code 128 or QR;
- original scanned/display value;
- normalized comparison value;
- provenance/role, such as supplier/original or ARIMAS-internal;
- status and effective/retirement timestamps;
- created/retired actor and reason where applicable.

Rules:

1. Barcode is a lookup/scan identity, never the primary Product ID.
2. Barcode is optional at product creation.
3. Multiple barcode records may point to the same product.
4. A normalized barcode value may be active for only one product across the agreed catalog scope.
5. Duplicate active values for the same product should not create redundant records; the API should return the existing identity or a clear conflict according to the final contract.
6. Retiring a barcode preserves its history and historical transaction links. Retired values are reserved and cannot be assigned to another product.
7. Barcode replacement is an explicit audited action; it does not rewrite old sales/receipts or change product identity.
8. Validate symbology-specific structure/check digits where applicable. Code 128 and QR payload validation must be defined by the accepted data contract; do not assume every QR payload is a product identifier.
9. Normalize only representation differences that are safe for the selected symbology. Do not strip meaningful leading zeros, alter case or remove characters without a documented canonicalization rule.
10. A generated internal barcode must use a controlled namespace/prefix and collision-resistant allocation; the format and issuing authority are DECISION REQUIRED.

### 4.4 Unit-of-measure model

**OWNER-APPROVED REQUIREMENT:** piece, package, carton, gram, kilogram and liter; product-specific conversion; base inventory unit; purchase and sale in different units; valid fractions; reject incompatible conversions; audit changes.

**ENGINEERING PROPOSAL:**
- Store stock quantities in the product's base inventory unit.
- Configure allowed purchase and sale units per product.
- Store an exact conversion factor from each configured unit to the base unit; do not rely on global assumptions such as every carton containing 12 packages.
- Permit chained conversions only if the full path is unambiguous and deterministic; otherwise require each allowed unit to map directly to the base unit.
- Use decimal-safe quantity precision; never binary floating point for persisted quantities or cost calculations.
- Each transaction snapshots the selected unit, entered quantity, conversion factor/version and resulting base quantity.
- A conversion change applies prospectively only. Existing receipts, movements and sales retain the conversion version used when they occurred.
- Reject zero/negative conversion factors, missing factors, incompatible dimensions, overflow/precision loss beyond configured bounds and conversions for units not enabled on that product.
- Fractional quantities are product-configurable. The product must explicitly state whether a sale/purchase can use fractional quantities and the allowed precision.
- Cost per transaction unit must be converted consistently to base-unit cost without rounding away material value.

**DECISION REQUIRED:** whether conversion factors are direct-to-base only or may be chained; the maximum decimal scale/rounding policy; whether package/carton are treated as count-only units with nested packaging levels; and how to handle opening balances when a product's base unit is changed. The safest default is to make the base unit immutable after the first posted stock movement and require a controlled conversion/reclassification operation for any later change.

## 5. Scope and branch model

**ENGINEERING PROPOSAL:** Product identity and barcode uniqueness are organization-wide because ARIMAS is one organization with multiple branches. Branch-specific stock, sellability, price and reorder settings belong to future domain-owned branch/product configuration, not to duplicated product records.

**DECISION REQUIRED before implementation:** confirm whether categories and product identity are global across all branches, and whether any product may have branch-specific names/codes/barcodes. The default proposal is global identity and globally unique barcodes; branch-level overrides must not create a second product identity.

## 6. Permissions and branch authorization

Candidate permission names (must be reconciled with the current permission registry before implementation):

| Permission | Intended operation |
|---|---|
| `product.read` | Read/search product records and permitted barcode metadata |
| `product.manage` | Create/edit/activate/deactivate/archive products |
| `product.category.manage` | Manage product categories |
| `barcode.manage` | Add, generate, replace or retire barcode identities |
| `product.units.manage` | Configure base, purchase and sale units/conversions |
| `product.label.print` | Generate/print/reprint permitted label payloads |

Backend authorization is authoritative; hiding a UI action is not security. Every request must enforce organization context and any branch scope required by the downstream operation. A user must not gain catalog-management rights merely because they can receive stock or operate POS.

**DECISION REQUIRED:** which roles may create/edit products, manage categories, generate/retire barcodes, alter units, and print labels. Owner approval is required before assigning these permissions to roles.

## 7. API contract candidates

These are candidate operations, not existing routes:

| Operation | Purpose | Key rules |
|---|---|---|
| `POST /products` | Create product without requiring barcode | Validate required identity fields and code uniqueness |
| `GET /products` | Search/filter/paginate | Name, internal code, status and category filters |
| `GET /products/:id` | Product detail | Include permitted barcode and unit configuration |
| `PATCH /products/:id` | Update editable product metadata | No identity replacement; audit changed fields |
| `POST /products/:id/activate` | Activate product | Validate readiness and permission |
| `POST /products/:id/deactivate` | Deactivate product | Preserve history; reject unsafe hard delete |
| `POST /products/:id/barcodes` | Add supplier/original or internal barcode | Normalize, validate and enforce global uniqueness |
| `POST /products/:id/barcodes/generate` | Generate optional internal barcode | Idempotent/retry-safe allocation; no silent duplicate |
| `POST /products/:id/barcodes/:barcodeId/retire` | Retire barcode | Preserve history; never reassign value |
| `PUT /products/:id/units` | Configure product units/conversions | Validate dimensional compatibility and effective date |
| `GET /products/lookup` | Resolve scan/search input | Return one unambiguous product or explicit ambiguous/not-found result |
| `POST /products/:id/labels/preview` | Produce label data/preview | No stock or financial mutation; permission-gated |

Every write contract must document authentication, permission, idempotency, DTO validation, transaction boundary, audit event, error schema and tests. Exact routes, HTTP verbs and DTO shapes are pending API design; no OpenAPI change is made by this document.

## 8. Audit, events and integration rules

Audit events must include actor, timestamp, entity, action, reason where relevant, and before/after values where meaningful. Product/barcode/unit changes must be append-only evidence; never rewrite audit history.

Candidate event names, only if a real consumer requires them:
- `catalog.product.created.v1`
- `catalog.product.updated.v1`
- `catalog.product.status_changed.v1`
- `catalog.product_barcode.added.v1`
- `catalog.product_barcode.retired.v1`
- `catalog.product_units.changed.v1`

Use the existing transactional Outbox only when a concrete downstream consumer is identified. Do not create events solely to populate an event catalog. Downstream Inventory/POS/Procurement must consume Catalog-owned application contracts; they must not directly mutate Catalog tables.

Catalog changes do not post journal entries. Product pricing, inventory valuation, COGS, invoices, payments and supplier liabilities remain in their respective domains; any future financial posting uses the existing central `LedgerService` only.

## 9. User workflows and UI acceptance

### 9.1 Product creation
- Authorized staff opens Products and creates a product with required name/category/code fields.
- Barcode may be omitted.
- Product is saved with a stable internal ID and visible internal code.
- The response—not optimistic UI state—confirms success.
- The product appears in search and its detail page.
- Validation and duplicate-code conflicts are visible and recoverable.

### 9.2 Add or generate barcode later
- Authorized staff opens an existing product and adds a supplier/original barcode or requests an internal barcode.
- The server validates type/value/uniqueness and records provenance.
- A duplicate belonging to another product is rejected with a safe conflict response.
- A retired barcode cannot be reused.
- Barcode history remains visible to permitted users.

### 9.3 Units and conversions
- Authorized staff selects the base inventory unit and permitted purchase/sale units.
- Staff enters product-specific conversion factors, e.g. 1 carton = 12 packages only for that product.
- The system previews equivalent base quantity and rejects incompatible/missing/invalid factors.
- A purchase or sale unit can differ from the base unit only when configured.
- Historical transactions preserve the conversion snapshot after future configuration changes.

### 9.4 Search and scan
- Search by name, internal product code or registered barcode.
- A scan must resolve deterministically; ambiguous matches never auto-select.
- Scanner input from USB/Bluetooth keyboard-wedge devices must be treated as untrusted input and validated server-side.
- Camera scanning is a later UI/device integration unless separately approved and tested.

### 9.5 Labels
- Preview and print/reprint a label with product name, selected price context and barcode where one exists.
- A product without barcode remains a valid catalog record; label output must not invent a barcode unless an authorized generation action is explicitly selected.
- Label print data is a snapshot for the print operation; printing does not mutate product, stock or finance records.

Shared UI states: loading, empty, validation, duplicate conflict, forbidden, not found, inactive/archived, server error and retry. Arabic RTL and English LTR, keyboard access, tablet/mobile layouts and readable barcode/identifier directionality must be tested.

## 10. Acceptance tests

### Product identity
- Create product with no barcode.
- Add barcode after product creation.
- Product internal ID remains unchanged after name, category, price-context or barcode changes.
- Internal code uniqueness and search work under concurrent create requests.
- Deactivated/archived products remain resolvable in historical records but cannot be selected for new operations.
- Hard deletion is blocked once referenced by a business record.

### Barcode
- Accept valid EAN-13 and UPC values with correct check digits; reject invalid values.
- Accept valid Code 128 and supported QR payload according to the final format contract.
- Allow multiple distinct barcodes for one product.
- Reject the same normalized active barcode on a different product, including concurrent requests.
- Preserve leading zeros and all meaningful characters.
- Retiring a barcode preserves audit/history and prevents reassignment to another product.
- Barcode replacement does not alter historical sale/receipt references.
- Generated internal barcode allocation is unique under concurrency and safe on retry.

### Units and conversions
- Validate approved unit families and product-specific conversion factors.
- Verify carton-to-package example with a configured factor of 12.
- Verify purchase unit differs from base unit and sale unit differs from base unit.
- Reject incompatible units, zero/negative factors, unconfigured units and disallowed fractions.
- Verify exact decimal quantity conversion and cost precision.
- Change conversion configuration and prove historical transaction snapshots remain unchanged.
- Verify base-unit change is blocked after posted stock exists unless a separately approved migration/reclassification operation is used.

### Security, audit and API
- Unauthorized roles cannot read/manage/print beyond their permissions.
- Cross-branch access cannot expose branch-restricted product configuration.
- Every create/update/status/barcode/unit mutation has an atomic audit record.
- Failed transactions leave neither partial catalog state nor orphaned audit/outbox rows.
- Idempotent retries do not create duplicate barcodes or duplicate product records.
- OpenAPI, permission matrix, integration tests and UI tests agree with the implemented behavior.

## 11. Decisions required before coding

| ID | Decision | Proposed default | Blocks |
|---|---|---|---|
| CAT-D01 | Product identity/category scope across branches | **APPROVED 2026-12-12:** one organization-wide catalog and product identity; branch-specific stock, availability and pricing remain in their owning domains | Resolved |
| CAT-D02 | Internal product code format and generator | **APPROVED:** centrally generated unique human-readable code, separate from immutable ID and barcode | Resolved |
| CAT-D03 | Product variants (size/flavor/packaging as distinct sellable items) | **APPROVED:** no variant aggregate in first slice; each independently sellable size/flavor/packaging is a separate product | Resolved |
| CAT-D04 | Barcode normalization rules per symbology | **APPROVED:** symbology-aware validation/canonicalization; preserve leading zeros, case and all meaningful characters | Resolved |
| CAT-D05 | Retired barcode retention/reuse | **APPROVED:** never reuse retired barcode values; retain history | Resolved |
| CAT-D06 | Internal barcode namespace/prefix and generation algorithm | **APPROVED:** optional internal barcode generated centrally with collision-safe allocation; exact symbology/prefix remains a technical configuration choice | Resolved in principle; format detail pending |
| CAT-D07 | Unit conversion topology | **APPROVED:** direct conversion to the base inventory unit in the first release; no chained conversions | Resolved |
| CAT-D08 | Quantity/cost decimal scale and rounding | **APPROVED:** decimal-safe arithmetic; precision/rounding scales must be explicitly specified and tested per operation before implementation | Resolved in principle; numeric precision pending |
| CAT-D09 | Base-unit changes after stock exists | **APPROVED:** base unit cannot change after first posted stock movement except through a controlled, audited migration/reclassification | Resolved |
| CAT-D10 | Role assignments for product/barcode/unit/label permissions | **APPROVED:** separate permissions for read/search, product management, barcode management/generation/retirement, unit configuration and label printing; concrete role-to-permission assignments require a separate matrix | Resolved in principle; role matrix pending |
| CAT-D11 | Product category hierarchy and deletion policy | **APPROVED:** categories are centrally managed; referenced categories are retired, never destructively deleted | Resolved |
| CAT-D12 | Label price context and templates | **APPROVED:** label price is the selected current branch price only when supplied by an authoritative pricing source; otherwise omit price or clearly mark unavailable | Resolved |
| CAT-D13 | QR payload contract | **APPROVED:** QR is treated as an opaque validated identifier; no arbitrary URL/payload execution or parsing | Resolved |

The approved requirements in Section 3 are not reopened by this decision table. The table contains only implementation choices that remain unresolved.

## 12. Delivery and change governance

1. Keep this document additive under the existing APP-007 blueprint PR. Do not edit or replace canonical maps in this planning slice.
2. Re-check main, relevant open PRs, stacked bases and source files immediately before any implementation PR.
3. After owner approval, implement Catalog identity and barcode registry in a dedicated, narrowly scoped implementation PR. Do not include Inventory stock movement, POS or Procurement in that PR.
4. Schema, migrations, module wiring, API/OpenAPI, permission registry, audit, tests and canonical-document updates must be coordinated in the implementation PR.
5. Run CI for the changed head and report the exact run and result. A previous documentation CI success is not evidence for future code changes.
6. Do not merge this documentation PR or start schema/runtime work solely because the document was committed.

## 13. Owner approvals recorded (2026-12-12)

The owner approved CAT-D01 through CAT-D13 as design decisions on 2026-12-12. The following implementation details remain intentionally open and must be resolved in technical design before coding:

- CAT-D06: exact internal barcode symbology, prefix/range and allocation format.
- CAT-D08: numeric precision, scale and rounding rules for quantity and cost.
- CAT-D10: concrete role-to-permission matrix and separation-of-duty rules.
- Label template dimensions/printer compatibility and final UI/API contracts.
- Detailed product required fields, category taxonomy and product code format/presentation.

Approval of these design decisions does not authorize an unreviewed broad implementation. The next gate is a technical contract review for the Catalog schema, API, permission matrix, audit events and acceptance tests, followed by explicit approval before runtime changes.

**Current status:** owner-approved design direction; no product behavior, schema, API, permission, UI or runtime implementation is claimed.
