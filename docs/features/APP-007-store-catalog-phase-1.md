# APP-007 Phase 1 — Store catalog (products, categories, units, barcodes, images)

**Status:** implemented on `feat/store-catalog-phase1` (not merged).
**Owner approvals (2026-12-14):**
- Claude implements and the other agent reviews.
- Phase 1 is approved, including an additive migration. A Neon backup is required before merge.
- Images are stored in the existing database.
- The customer app store will support ordering with delivery or pickup at the gym (Phase 4).

**Builds on:** `docs/APP-007-MAIN-RECONCILIATION-AND-CATALOG-CONTRACT-2026-12-14.md` (PR #178).

## Scope

**Sidebar.** A new **Store / المتجر** group holds **Products** (`#/store/products`) and **Categories** (`#/store/categories`). The **Orders** page arrives with the POS phase, because there are no orders before then.

**Products page:**
- A welcome card titled «إدارة المنتجات», with «إضافة منتج» and «الفئات» buttons.
- Search by name, product code or active barcode.
- A category filter that includes sub-categories.
- Current and deleted views.
- A detailed list with preview, edit and delete (archive) actions; deleted products can be restored.

**Product data:**
- Name, description, optional code (not unique), and an optional category in the same branch.
- Price per base unit in the branch currency.
- Base unit, plus up to 10 extra units, each with a factor and for-sale/for-purchase flags.
- Visibility in POS and in the customer app.
- Up to 8 images; the first is the main image.
- Up to 10 active barcodes, with retired history.

**Categories page:**
- A card titled «إدارة الفئات», with an «إضافة قسم» button and search.
- A nested list, up to 4 levels deep, with edit and delete.
- Deleting archives the category, and only when it has no active products or sub-categories.

**Units of measure:**
- Eleven system units are seeded by the migration.
- The owner may add units (`unit.manage`).
- System units cannot be renamed or disabled.

## Rules

**Branch scope.** Products and categories are branch-local:
- There is no organization-wide product identity.
- The same name in two branches is two products.
- Every read and write checks the caller's branch scope on the server.

**Barcodes:**

| Type | Rule |
|---|---|
| EAN-13, UPC-A | Check digit validated; leading zeros kept |
| Code 128 | Printable ASCII, case kept |
| QR | Payload kept exactly as entered |

- An active value is unique per branch through `(branch_id, active_value)`; `active_value` is null once the barcode is retired.
- Retired values stay in history.
- Reusing a retired value requires a stated reason, and is audited as `PRODUCT_BARCODE_REUSED`.
- Barcodes can be generated on demand as in-store EAN-13 (GS1 prefix `2`).

**Images:**
- JPEG, PNG or WebP. The declared type must match the file signature.
- At most 1.5 MB each; the browser resizes images to a 1200 px longest edge first.
- Images are served only through the authenticated API, as base64, and shown as `data:` URLs. The CSP `img-src 'self' data:` is unchanged.

**Archive, never delete:**
- Products and categories are archived, so their history stays.
- Archived products cannot be edited until they are restored.

**Audit.** Every write records an audit row:
- `PRODUCT_*`
- `PRODUCT_CATEGORY_*`
- `CATALOG_UNIT_*`
- `PRODUCT_BARCODE_*`
- `PRODUCT_IMAGE*`

Price changes keep the previous and new price.

## Permissions (server and interface)

| Permission | Allows | Default roles |
|---|---|---|
| `product.read` | Store menu, product and category lists, preview, images | OWNER, BRANCH_MANAGER, RECEPTIONIST, ACCOUNTANT |
| `product.create` | Add product | OWNER, BRANCH_MANAGER |
| `product.update` | Edit product, price, units, visibility, images, barcodes | OWNER, BRANCH_MANAGER |
| `product.delete` | Delete (archive) and restore products | OWNER, BRANCH_MANAGER |
| `category.manage` | Add, edit, delete categories | OWNER, BRANCH_MANAGER |
| `unit.manage` | Add or change owner-defined units | OWNER |

- A control the staff member is not allowed to use is not rendered.
- The same rule is enforced by the API: 403 for the permission, 403 for branch scope.
- A direct link to a store page without `product.read` returns to the dashboard.

Roles are fixed in code. Per-employee custom permissions are a separate decision.

## Out of scope (later phases)

| Phase | Work |
|---|---|
| 2 | Stock: opening balance, adjustments, current balance, no negative stock |
| 3 | POS from dashboard quick services; sales as invoices and payments in the cash session; Orders page; `pos.sell`, `pos.discount`, `pos.cancel`, `order.read` |
| 4 | Customer app store with ordering, delivery or pickup, reading this same catalog |

## Acceptance checklist

- [x] Additive migration only; schema parity "No difference detected".
- [x] End-to-end API tests cover:
  - units and their owner-only management;
  - category tree rules and cross-branch refusal;
  - product create, search, filter, update, archive and restore with per-action permissions;
  - barcode validation, duplicates, retire and reuse-with-reason, and generation;
  - images: type and signature checks, order, removal.
- [x] Interface tests:
  - controls are hidden without permission;
  - dialogs open;
  - the store is hidden, also by direct link, without `product.read`;
  - no horizontal overflow at 320, 390, 768 and 1440 px.
- [x] OpenAPI documents all 19 catalog operations; the route drift check passes.
