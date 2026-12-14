-- APP-007 slice 1: catalog foundation (products, categories, units, barcodes, images). Additive only.
-- CreateEnum
CREATE TYPE "CatalogStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "BarcodeSymbology" AS ENUM ('EAN13', 'UPCA', 'CODE128', 'QR');

-- CreateEnum
CREATE TYPE "ProductBarcodeStatus" AS ENUM ('ACTIVE', 'RETIRED');

-- CreateEnum
CREATE TYPE "ProductBarcodeSource" AS ENUM ('MANUAL', 'GENERATED');

-- CreateTable
CREATE TABLE "product_units" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name_ar" VARCHAR(60) NOT NULL,
    "name_en" VARCHAR(60) NOT NULL,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "product_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_categories" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "parent_id" UUID,
    "name" VARCHAR(80) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "status" "CatalogStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "product_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "category_id" UUID,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(2000),
    "code" VARCHAR(64),
    "price" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "base_unit_id" UUID NOT NULL,
    "show_in_pos" BOOLEAN NOT NULL DEFAULT true,
    "show_in_store" BOOLEAN NOT NULL DEFAULT false,
    "status" "CatalogStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_unit_options" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "factor" DECIMAL(12,3) NOT NULL,
    "for_sale" BOOLEAN NOT NULL DEFAULT true,
    "for_purchase" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_unit_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_barcodes" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "value" VARCHAR(512) NOT NULL,
    "symbology" "BarcodeSymbology" NOT NULL,
    "source" "ProductBarcodeSource" NOT NULL DEFAULT 'MANUAL',
    "status" "ProductBarcodeStatus" NOT NULL DEFAULT 'ACTIVE',
    "active_value" VARCHAR(512),
    "reuse_reason" VARCHAR(200),
    "retire_reason" VARCHAR(200),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retired_at" TIMESTAMPTZ(6),

    CONSTRAINT "product_barcodes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_images" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "content_type" VARCHAR(32) NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_images_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "product_units_code_key" ON "product_units"("code");

-- CreateIndex
CREATE INDEX "product_categories_branch_id_status_sort_order_idx" ON "product_categories"("branch_id", "status", "sort_order");

-- CreateIndex
CREATE INDEX "product_categories_parent_id_idx" ON "product_categories"("parent_id");

-- CreateIndex
CREATE INDEX "products_branch_id_status_name_idx" ON "products"("branch_id", "status", "name");

-- CreateIndex
CREATE INDEX "products_category_id_idx" ON "products"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_unit_options_product_id_unit_id_key" ON "product_unit_options"("product_id", "unit_id");

-- CreateIndex
CREATE INDEX "product_barcodes_branch_id_value_idx" ON "product_barcodes"("branch_id", "value");

-- CreateIndex
CREATE INDEX "product_barcodes_product_id_status_idx" ON "product_barcodes"("product_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "product_barcodes_branch_id_active_value_key" ON "product_barcodes"("branch_id", "active_value");

-- CreateIndex
CREATE INDEX "product_images_product_id_position_idx" ON "product_images"("product_id", "position");

-- AddForeignKey
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "product_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "product_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_base_unit_id_fkey" FOREIGN KEY ("base_unit_id") REFERENCES "product_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_unit_options" ADD CONSTRAINT "product_unit_options_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_unit_options" ADD CONSTRAINT "product_unit_options_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "product_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_barcodes" ADD CONSTRAINT "product_barcodes_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_barcodes" ADD CONSTRAINT "product_barcodes_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Data-integrity rules the schema language cannot express.
ALTER TABLE "products" ADD CONSTRAINT "products_price_non_negative" CHECK ("price" >= 0);
ALTER TABLE "products" ADD CONSTRAINT "products_name_not_blank" CHECK (length(btrim("name")) > 0);
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_name_not_blank" CHECK (length(btrim("name")) > 0);
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_not_own_parent" CHECK ("parent_id" IS NULL OR "parent_id" <> "id");
ALTER TABLE "product_unit_options" ADD CONSTRAINT "product_unit_options_factor_positive" CHECK ("factor" > 0);
ALTER TABLE "product_barcodes" ADD CONSTRAINT "product_barcodes_active_value_matches_status" CHECK (
  ("status" = 'ACTIVE' AND "active_value" = "value" AND "retired_at" IS NULL)
  OR ("status" = 'RETIRED' AND "active_value" IS NULL AND "retired_at" IS NOT NULL)
);
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_position_non_negative" CHECK ("position" >= 0);
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_byte_size_matches" CHECK ("byte_size" = octet_length("data") AND "byte_size" > 0);
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_content_type_allowed" CHECK ("content_type" IN ('image/jpeg', 'image/png', 'image/webp'));

-- Foundational units of measure. The owner can add more; system units cannot be renamed or disabled.
INSERT INTO "product_units" ("id", "code", "name_ar", "name_en", "is_system", "is_active", "created_at", "updated_at") VALUES
  (gen_random_uuid(), 'piece', 'قطعة', 'Piece', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'box', 'علبة', 'Box', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'pack', 'عبوة', 'Pack', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'carton', 'كرتونة', 'Carton', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'bottle', 'زجاجة', 'Bottle', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'bag', 'كيس', 'Bag', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'cup', 'كوب', 'Cup', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'kg', 'كيلوجرام', 'Kilogram', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'g', 'جرام', 'Gram', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'l', 'لتر', 'Litre', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'ml', 'مليلتر', 'Millilitre', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
