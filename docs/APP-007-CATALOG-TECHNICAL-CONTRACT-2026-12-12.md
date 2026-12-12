# APP-007 — Catalog Technical Contract (Design Gate)

**Document ID:** APP-007-CAT-002  
**Status:** Owner-approved Catalog technical contract inputs; implementation not authorized  
**Repository:** `amer7422-code/arimasgym`  
**Baseline inspected:** `main @ 97ba122133febdca19592998ee1c40845be97ee8`  
**Parent:** `APP-007-GAP-ANALYSIS-AND-EXECUTION-BLUEPRINT-2026-12-12.md`  
**Feature design:** `APP-007-CATALOG-BARCODE-IDENTITY-SPEC-2026-12-12.md`  
**Change type:** Additive documentation only

## 1. Purpose and status

Translate the owner-approved Catalog & Barcode design into a source-aligned technical contract for a later implementation PR. This document does not add Prisma models, migrations, controllers, permissions, UI or runtime behavior.

### Evidence labels

- **VERIFIED SOURCE FACT:** observed in the inspected `main` source at the baseline above.
- **OWNER-APPROVED:** explicit owner decision recorded on 2026-12-12; implementation must follow it unless a later owner-approved change supersedes it.
- **ENGINEERING PROPOSAL:** recommended technical design, not yet an implementation fact.
- **DECISION REQUIRED:** exact detail remains open and blocks the affected implementation.

## 2. Source facts that constrain the design

1. **VERIFIED SOURCE FACT:** the repository is a single-organization, multi-branch application. `prisma/schema.prisma` explicitly states no tenant ID and application-layer branch scoping. `Branch` is an existing model; there is no separate Organization table in the inspected schema.
2. **VERIFIED SOURCE FACT:** current runtime module composition is in `src/domain.modules.ts`; `src/app.module.ts` imports the existing modules. Catalog is not currently in that graph.
3. **VERIFIED SOURCE FACT:** `src/common/permissions.ts` contains a fixed permission-code list and maps those permissions to fixed `StaffRole` values. Custom roles are not supported in this release. Branch scope is checked separately.
4. **VERIFIED SOURCE FACT:** `AuditService.record(entry, db)` accepts a Prisma transaction client and derives actor/request context. Sensitive audit keys are prohibited. Audit rows are append-only at the database layer.
5. **VERIFIED SOURCE FACT:** `AuditModule` exports the audit and outbox services. The Outbox is durable and should be used only for a real consumer contract.
6. **VERIFIED SOURCE FACT:** `docs/openapi.json` is a generated/source-aligned route inventory; CI checks route/auth drift. The current OpenAPI describes broad response DTOs and requires explicit permission metadata.
7. **VERIFIED SOURCE FACT:** `docs/MASTER-FEATURE-CATALOG.md` and `docs/DOMAIN-RELATIONSHIP-MAP.md` are the current source-aligned planning references on main. They identify POS/Inventory/Procurement as future domains and prohibit cross-module table writes.
8. **VERIFIED SOURCE FACT:** no Product, ProductCategory, ProductBarcode or product-unit models/routes are present in the inspected baseline schema/module graph.

## 3. Owner-approved contract inputs

- One organization-wide product catalog and stable product identity; branch-specific stock, availability and pricing remain in their owning domains.
- Product can be created without a barcode; barcode can be added later.
- Multiple barcode identities may belong to one product; an internal barcode is optional.
- Barcode values are unique, symbology-aware, preserve meaningful characters and leading zeros, and retired values are never reassigned.
- Product variants are not a separate aggregate in the first slice. Independently sellable sizes/flavors/packaging are separate products.
- Product code is centrally generated, human-readable, unique and distinct from immutable database ID and barcode.
- Units include piece, package, carton, gram, kilogram and liter. Each product has a base inventory unit; purchase/sale units map directly to it using product-specific conversion factors.
- No chained unit conversions in the first release. Base unit cannot change after the first posted stock movement except through a controlled, audited migration/reclassification.
- **OWNER-APPROVED:** stock quantities use `Decimal(18,6)` and direct unit conversion factors use `Decimal(24,12)`; never use binary floating-point for persisted quantities or conversion arithmetic.
- **OWNER-APPROVED:** unit cost retains high internal precision through inventory calculations and conversions; rounding occurs only at the financial posting boundary according to the applicable currency scale and the existing central `LedgerService` contract. Exact intermediate arithmetic/rounding implementation must be covered by tests.
- Separate permissions are required for product read/search, product management, barcode management/generation/retirement, unit configuration and label printing.
- Categories are centrally managed; categories referenced by products are retired, not destructively deleted.
- Label price is included only when obtained from an authoritative selected-branch pricing source; otherwise it is omitted or clearly marked unavailable.
- QR is an opaque validated identifier; do not execute arbitrary URLs or parse arbitrary payloads.

## 4. Proposed module boundary

**ENGINEERING PROPOSAL:** introduce a `CatalogModule` in the existing modular monolith. It owns only product identity, categories, barcode identities, product-specific unit configuration and label payload generation.

- Catalog writes only Catalog-owned tables.
- Catalog does not own stock quantities, warehouses, locations, lots, expiry, purchase orders, receiving, sales, branch stock availability or product pricing.
- POS, Inventory and Procurement will consume Catalog application services/contracts when those future modules are introduced; they must not write Catalog tables directly.
- Product identity is global to the single ARIMAS organization. Do not add `tenantId`, `organizationId`, or a redundant Organization table for this feature.
- Do not add `branchId` to the global Product or ProductBarcode identity. A branch ID may appear in a label-price lookup request and must then be authorized against staff branch scope.
- Do not add a new ledger or post financial entries from Catalog.

## 5. Proposed data model (conceptual, not Prisma source)

### 5.1 Product

Candidate fields:

| Field | Contract |
|---|---|
| id | UUID primary key; immutable authoritative identity |
| code | **OWNER-APPROVED:** centrally generated format `PRD-000001`, backed by a database sequence/counter, globally unique, immutable and never reused; sequence gaps are acceptable |
| name | **OWNER-APPROVED:** required searchable display name; not an identity key |
| description | Optional descriptive text |
| categoryId | **OWNER-APPROVED:** optional relation to Catalog-owned category |
| status | DRAFT / ACTIVE / INACTIVE / ARCHIVED proposal |
| baseUnitCode | **OWNER-APPROVED:** required controlled unit code for stock-tracked products; services/non-stock items are excluded from the first inventory release |
| createdAt / updatedAt | UTC timestamps |
| createdBy / updatedBy | Optional explicit actor fields if needed beyond AuditLog; avoid duplicate sources of truth |

Rules:
- Product ID and code are never derived from a barcode.
- Product code is globally unique and is never reassigned after retirement.
- Product name may be corrected; it must not be unique.
- Hard delete is prohibited once a product is referenced by any business record.
- A product that has posted stock movement cannot change base unit through ordinary update.
- Product status transitions are audited.
- No price, stock quantity, branch availability or inventory valuation field belongs on Product.

### 5.2 ProductCategory

Candidate fields: UUID ID, optional parent ID, unique category code, name, status, created/updated timestamps. Category hierarchy should be supported with a parent relation but must reject cycles. A category referenced by a product is retired rather than deleted. Exact required category fields and seed taxonomy remain open.

### 5.3 ProductBarcode

Candidate fields: UUID ID, product ID, symbology, original value, canonical/normalized value, role/provenance (SUPPLIER_ORIGINAL / ARIMAS_INTERNAL), status (ACTIVE / RETIRED), created/retired timestamps and retirement reason.

Database invariants:
- A barcode row belongs to exactly one product.
- Enforce a global unique constraint on the canonical barcode identity across **all** rows, including retired rows. This is stronger and safer than a partial unique constraint on active rows because retired values must never be reassigned.
- Preserve the original scanned value for display/audit. Canonicalization must be symbology-aware and may not strip leading zeros or meaningful case/characters.
- Concurrent registration of the same canonical value must produce one winner and a deterministic conflict for the other request.
- A barcode replacement adds a new barcode record and retires the old one; it does not overwrite history.
- QR data is opaque; reject unsupported payload lengths/characters per the final schema contract and never navigate to or execute embedded URLs.

### 5.4 Unit reference and product-specific units

**ENGINEERING PROPOSAL:** use a controlled `UnitOfMeasure` reference table rather than hard-coding all units as a Prisma enum, so approved unit vocabulary can evolve without changing product identity. Seed the initially approved units: `piece`, `package`, `carton`, `gram`, `kilogram`, `liter`.

Each unit has a stable code and dimension (COUNT, MASS, VOLUME). Package/carton are count/packaging units; their meaning is product-specific.

Candidate `ProductUnit` fields: product ID, unit code, conversion factor to base unit, allowed-for-purchase flag, allowed-for-sale flag, fractional-quantity flag, quantity scale and active state.

Rules:
- Each stock-tracked product has exactly one base unit.
- Every configured purchase/sale unit maps directly to the base unit. No conversion chains.
- Unit dimensions must be compatible. Package/carton relationships are product-specific and must not be inferred globally.
- Conversion factor must be positive and decimal-safe.
- Snapshot unit code, entered quantity, conversion factor/version and resulting base quantity on every later stock transaction.
- Conversion edits are prospective and audited; they never rewrite historical quantities.
- Base-unit change is blocked after first posted stock movement unless a controlled audited migration is designed and approved.

### 5.5 Product code and barcode allocators

**OWNER-APPROVED:** allocate product codes in the exact display format `PRD-000001` through an organization-wide database-backed counter or sequence with a unique database constraint. Never use `MAX(code)+1` or in-memory counters. Retries must be safe and gaps are acceptable; uniqueness and non-reuse are mandatory.

**OWNER-APPROVED:** internal barcodes use Code 128 and a namespace separate from product codes and externally supplied EAN/UPC identifiers. Internal barcode generation remains optional, atomic and collision-safe. Do not represent an internally generated Code 128 value as EAN-13/UPC.

**ENGINEERING FOLLOW-UP REQUIRED:** document and validate the internal Code 128 value format/prefix and symbology-specific canonicalization before implementation; the approval of Code 128 does not authorize arbitrary barcode payloads or weaken global uniqueness.

## 6. API contract proposal

Route names below are proposed; exact paths and DTO schemas must be reconciled with the current NestJS controller conventions and OpenAPI generator before coding.

| Method / route | Permission proposal | Behavior |
|---|---|---|
| GET `/products` | `product.read` | Paginated search by name, code, barcode, category and status |
| POST `/products` | `product.manage` | Create product; barcode optional; code allocated server-side |
| GET `/products/:productId` | `product.read` | Product details, categories, barcodes and unit configuration |
| PATCH `/products/:productId` | `product.manage` | Update editable metadata; immutable ID/code rules apply |
| POST `/products/:productId/activate` | `product.manage` | Activate after readiness validation |
| POST `/products/:productId/deactivate` | `product.manage` | Deactivate without deleting history |
| GET `/product-categories` | `product.read` | List/search category tree |
| POST `/product-categories` | `product.category.manage` | Create category |
| PATCH `/product-categories/:categoryId` | `product.category.manage` | Rename/reparent or update status; prevent cycles |
| POST `/products/:productId/barcodes` | `barcode.manage` | Register supplier/original or internal barcode |
| POST `/products/:productId/barcodes/generate` | `barcode.manage` | Optional internal barcode allocation; idempotent retry |
| POST `/products/:productId/barcodes/:barcodeId/retire` | `barcode.manage` | Retire barcode permanently with reason |
| PUT `/products/:productId/units` | `product.units.manage` | Configure base/purchase/sale units and direct conversion factors |
| POST `/products/:productId/labels/preview` | `product.label.print` | Build label payload; branch price included only from authoritative price service |

Every route must declare auth, permission, branch-scope behavior, DTO validation, stable error envelope, pagination where applicable, idempotency for allocation-sensitive POSTs, audit event and OpenAPI metadata. The API must return an explicit conflict for duplicate barcode/code and an explicit not-found/ambiguous result for lookup. Barcode lookup must never silently choose among multiple products.

## 7. Permission model proposal

The current permission registry in `src/common/permissions.ts` uses fixed permission codes and a Prisma `StaffRole` enum mapped to role permissions in code. **OWNER-APPROVED DIRECTION:** ARIMAS must support configurable roles and role-permission assignments, extending the existing authorization and branch-scope mechanisms rather than creating a parallel authorization framework. The current enum assignments are the migration baseline, not a permanent limit on the number or shape of roles.

Candidate permission codes:
- `product.read`
- `product.manage`
- `product.category.manage`
- `barcode.manage`
- `product.units.manage`
- `product.label.print`
- `role.manage` — create, edit, clone, retire/delete and maintain role definitions and their permission sets.
- `role.assign` — assign, replace/transfer and revoke roles for staff within authorized organization/branch scope.

**OWNER-APPROVED ROLE MANAGEMENT REQUIREMENTS (2026-12-12):**
- Authorized role administrators must be able to add roles, edit role names/descriptions and permission sets, copy/clone an existing role into a new independently editable role, and transfer permissions between roles.
- They must be able to move a staff assignment from one role to another and manage the branch/organization scope of an assignment, subject to the actor's own authorization scope.
- **OWNER-APPROVED BRANCH-SCOPE REQUIREMENT (2026-12-12):** each role must have an explicit scope choice: organization-wide (all branches) or branch-scoped (one or more specifically selected branches). The selected scope must be visible and enforceable, not inferred from the employee's default branch.
- Existing built-in roles (OWNER, BRANCH_MANAGER, RECEPTIONIST, ACCOUNTANT, TRAINER and KIOSK) must be migrated/preserved as initial system role definitions; the system must also support additional custom roles without requiring a code enum change for each new role.
- OWNER is a protected break-glass/system role: it cannot be deleted, retired, cloned into an equivalent owner-privilege bypass, or have its essential owner-administration authority removed. The system must always retain at least one active OWNER assignment.
- A role with active staff assignments cannot be hard-deleted. It must first be reassigned/replaced, or retired/archived while preserving historical references. Unassigned custom roles may be deleted only if no audit/history or other references would be orphaned; otherwise retire them.
- Role cloning copies the selected permission set and permitted scope configuration at the time of cloning; it creates a new role identity and does not remain linked to the source role.

### 7.1 Branch scope semantics

**OWNER-APPROVED:** scope is configured explicitly for each role; the role must be marked either `ORGANIZATION_WIDE` (applies across all branches) or `BRANCH_SCOPED` (limited to explicitly selected branch(es)). The system must not silently interpret an omitted branch as all branches.

**ENGINEERING PROPOSAL:** keep permission grants and branch scope as separate authorization dimensions. A role definition owns its permission set and scope mode; a staff-role assignment carries the actual branch scope selected within that mode. For `ORGANIZATION_WIDE`, the assignment applies to all current branches and follows newly added branches according to the organization's active-branch policy. For `BRANCH_SCOPED`, the assignment must name one or more existing branches and grants no access outside them. The server must validate both the permission and requested branch on every operation. A user's effective access is the intersection of the permissions granted by their assigned role(s) and the branch scope of the applicable assignment(s); multiple assignments must not implicitly widen scope beyond their explicit union.

The same custom role definition may be assigned to different staff with different allowed branch selections only if the role is `BRANCH_SCOPED`; an organization-wide role assignment always has organization-wide scope. Role transfer between employees or branches must preserve a before/after audit record and must not create a temporary privilege expansion.
- Permission transfer must be explicit and auditable; it must not silently grant permissions beyond the acting administrator's authority.
- Role-definition changes and role assignments must be audited, including before/after permission sets, actor, time and applicable branch context. Changes must take effect consistently in authorization checks and session/token refresh behavior.

Permission checks must be enforced server-side. Branch scope is separate from permission checks. Global catalog management is not automatically granted by branch-scoped stock/POS permissions. Label-price requests must enforce access to the requested branch. Role management is initially OWNER-only unless a later owner-approved delegation policy is defined.

**DECISION REQUIRED:** final role-to-permission matrix for OWNER, BRANCH_MANAGER, RECEPTIONIST, ACCOUNTANT, TRAINER, KIOSK and any custom roles; define protected system-role editability beyond OWNER and the exact UI/API workflow for moving a role or its assignments. The owner-approved scope modes are binding; implementation must still define safe defaults and validation details without weakening them. No unapproved role grants are inferred.

## 8. Transaction, audit and event rules

- Every Catalog mutation and its AuditLog row must commit or roll back in the same Prisma transaction.
- Use the existing `AuditService.record(entry, tx)`; do not create a second audit subsystem.
- Audit actions must identify entity/action/actor/roles/request/branch context and before/after values where meaningful. Never log credentials, tokens, full request bodies or sensitive payloads.
- Barcode generation and product-code allocation must be safe under concurrency. Use database uniqueness as the final authority.
- Use existing IdempotencyKey behavior for retry-sensitive API operations where the route contract supports it.
- Do not emit Outbox events until a real downstream consumer and event schema are specified. If later required, persist event in the same transaction and follow existing aggregate-version/idempotency conventions.
- Catalog mutations do not post financial journals. Any later financial operation must use the existing Finance `LedgerService` only.

Candidate audit actions:
- `catalog.product.created`
- `catalog.product.updated`
- `catalog.product.status_changed`
- `catalog.category.created`
- `catalog.category.updated`
- `catalog.barcode.added`
- `catalog.barcode.retired`
- `catalog.product_units.changed`

## 9. Search, scanning and labels

- Search by exact product code and barcode, plus normalized name search. Search result ordering must be deterministic.
- Exact barcode lookup should be indexed on canonical value and return one product or a clear not-found result.
- If the same input can represent a product code and barcode, precedence must be deterministic and documented; never return a random match.
- USB/Bluetooth keyboard-wedge scanners are treated as untrusted keyboard input. Server-side validation remains mandatory.
- Camera scanning is not part of this Catalog API slice unless separately scoped and tested.
- Label preview is read-only. It must not mutate Product, stock or finance.
- Label data includes product name, product code, selected branch price only when supplied by an authoritative pricing source, and barcode only if one exists or an authorized generation action has already created one.
- Printer dimensions, paper sizes, thermal-printer protocols and direct device integration are out of scope for this contract and require separate acceptance criteria.

## 10. Required tests and release gates

### Database and migration
- Existing production data remains unchanged; migration is additive and reversible where safe.
- Unique product code and global barcode canonical-value constraints are enforced in PostgreSQL.
- Retired barcode remains reserved and cannot be reassigned.
- Category parent relation rejects self-reference and cycles.
- Product references use restrictive deletion semantics; no cascade can erase catalog history.
- Unit conversion factor is positive and decimal-safe; product base-unit constraints are enforced.
- Concurrent code/barcode allocations cannot collide.

### Service and API
- Create product without barcode; add barcode later.
- Create distinct products for independently sellable sizes/flavors/packaging.
- Reject duplicate barcode across products and duplicate product code.
- Preserve leading zeros, case and meaningful barcode characters according to symbology.
- Reject malformed EAN-13/UPC check digits and invalid Code 128/QR payloads per the final validator contract.
- Retire barcode and prove it cannot be reused.
- Direct conversion to base unit works; chained conversion is rejected.
- Reject incompatible dimensions, zero/negative factors and disallowed fractional quantities.
- Conversion change does not rewrite historical transaction snapshots.
- Base unit cannot change after posted stock exists through ordinary update.
- Idempotent retries do not allocate a second code/barcode.
- Every successful mutation creates exactly one matching audit record; failed transaction creates neither business row nor audit row.
- Unauthorized roles and out-of-scope branch requests are denied.
- Route metadata, OpenAPI and permission registry remain in sync.

### UI
- Product list/detail/create/edit/category/unit/barcode/label states cover loading, empty, validation, conflict, forbidden, not found, inactive and retry.
- Barcode optional at creation is obvious; no fake placeholder barcode is generated.
- RTL/LTR display preserves barcode direction and leading zeros.
- Tablet/mobile layouts and keyboard accessibility are tested.
- Label preview works without a price source and does not invent a price.

### CI / architecture
- Prisma format/validate/generate and migration checks pass.
- Unit, integration, authorization, audit and API contract tests pass.
- Architecture boundary tests prove Catalog is the only writer to its tables.
- Existing Finance/Ledger, Members, Subscriptions and Attendance tests remain green.
- Update Master Feature Catalog, Domain Relationship Map and OpenAPI inventory in the same implementation PR when runtime status/contracts actually change.

## 11. Owner-approved technical decisions and remaining implementation gates

The following six technical decisions are **OWNER-APPROVED on 2026-12-12** and are binding inputs to implementation:

| ID | Approved decision | Implementation constraint |
|---|---|---|
| TECH-CAT-01 | Product code format is `PRD-000001` | Centrally allocated, database-backed, globally unique, immutable and never reused; gaps are acceptable. |
| TECH-CAT-02 | Internal barcode symbology is Code 128 | Internal Code 128 identities remain separate from supplier/retail EAN/UPC values; generation is optional and collision-safe. |
| TECH-CAT-03 | Quantity precision is `Decimal(18,6)` and conversion factor precision is `Decimal(24,12)` | Use exact decimal/numeric arithmetic, validate scale and bounds, and never use floating-point for persisted inventory quantities or conversions. |
| TECH-CAT-04 | Unit cost retains high internal precision; round at financial posting | Apply currency-scale rounding only at the central financial posting boundary; preserve the existing `LedgerService` as the sole posting path. |
| TECH-CAT-05 | Product name is required; category is optional; stock-tracked products require a base unit | Validate these rules in DTOs and domain services, with database constraints where appropriate. |
| TECH-CAT-06 | Non-stock services are excluded from the first inventory release | Do not add service/non-stock item behavior to this first Catalog/Inventory implementation slice. |

The following items remain **DECISION REQUIRED** or require implementation-level verification; approval of the six decisions above does not silently resolve them:

| ID | Remaining question | Required next action |
|---|---|---|
| TECH-CAT-07 | Role model and role-to-permission matrix | Design configurable role definitions, seeded system roles, custom roles, clone/edit/retire/delete and assignment transfer; approve the exact permission matrix and delegation policy before implementation. The owner-approved per-role scope modes (organization-wide or selected branch(es)) are binding. |
| TECH-CAT-08 | Category taxonomy and hierarchy depth | Define initial categories and maximum hierarchy/cycle rules before seeding. |
| TECH-CAT-09 | Barcode canonicalization implementation | Verify Code 128 and EAN/UPC validators, canonicalization, scanner input constraints and QR policy; preserve original values and leading zeros. |
| TECH-CAT-10 | Label format/printers | Define label sizes, printer protocol and whether browser PDF/print is sufficient for first release. |
| TECH-CAT-11 | Internal Code 128 value format/prefix | Define a collision-safe internal value namespace that cannot be confused with external supplier/retail codes. |
| TECH-CAT-12 | Numeric boundary behavior | Specify and test maximum quantity/cost bounds, intermediate precision, overflow handling and currency rounding examples before migration/service implementation. |

## 12. Implementation sequencing

1. Owner reviews this technical contract and resolves the blockers in Section 11.
2. Re-check current `main`, all open PRs, branch ancestry, schema, migrations, module graph, permission helpers, AuditService and OpenAPI tooling immediately before coding.
3. Prepare a dedicated Catalog implementation PR with only Catalog schema/migration/module/service/controller/DTO/permissions/audit/tests/OpenAPI/UI scaffolding required for product identity.
4. Do not include stock movements, warehouse/location, lots/expiry/FEFO, suppliers, procurement, POS, inventory valuation or finance posting in that PR.
5. Add Catalog to canonical maps and feature status in the same implementation PR; do not create competing maps.
6. Run CI on the exact implementation head and report actual check conclusions.
7. Do not merge without the required review/approval gates.

**Current status:** technical contract updated with six owner-approved technical decisions, configurable-role direction and explicit per-role branch-scope requirement on 2026-12-12. Remaining blockers are listed in Section 11. No runtime or schema implementation is claimed.