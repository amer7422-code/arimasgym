import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { CatalogStatus, Prisma, ProductBarcodeSource, ProductBarcodeStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertBranch, hasPermission, type StaffContext } from '../auth/staff-scope';
import { fmt } from '../common/money';
import { pageResult, pageWindow } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { generateInStoreEan13, normalizeBarcode } from './barcodes';
import { decodeImage, MAX_IMAGES_PER_PRODUCT } from './images';
import { InventoryService } from './inventory.service';
import { stockSummary } from './inventory.rules';
import type {
  AddBarcodeDto,
  AddProductImageDto,
  CategoryListQueryDto,
  CreateCategoryDto,
  CreateProductDto,
  CreateUnitDto,
  ProductListQueryDto,
  ProductUnitOptionDto,
  ReorderProductImagesDto,
  RetireBarcodeDto,
  UnitListQueryDto,
  UpdateCategoryDto,
  UpdateProductDto,
  UpdateUnitDto,
} from './catalog.dto';
import type {
  BarcodeResponse,
  CategoryResponse,
  ProductDetailResponse,
  ProductImageDataResponse,
  ProductListItem,
  ProductPageResponse,
  UnitResponse,
} from './catalog.response';

type Tx = Prisma.TransactionClient;

const MAX_CATEGORY_DEPTH = 4;
const MAX_ACTIVE_BARCODES = 10;
const GENERATE_ATTEMPTS = 8;

const unitSelect = { id: true, code: true, nameAr: true, nameEn: true, isSystem: true, isActive: true } as const;

const listInclude = {
  category: { select: { id: true, name: true } },
  baseUnit: { select: unitSelect },
  barcodes: {
    where: { status: ProductBarcodeStatus.ACTIVE },
    orderBy: { createdAt: 'asc' },
    select: { id: true, value: true, symbology: true },
  },
  images: { orderBy: { position: 'asc' }, select: { id: true, position: true, contentType: true, byteSize: true } },
  stock: { select: { quantity: true, lowStockThreshold: true } },
} satisfies Prisma.ProductInclude;

const detailInclude = {
  ...listInclude,
  unitOptions: { orderBy: { createdAt: 'asc' }, include: { unit: { select: unitSelect } } },
  barcodes: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.ProductInclude;

type ListRow = Prisma.ProductGetPayload<{ include: typeof listInclude }>;
type DetailRow = Prisma.ProductGetPayload<{ include: typeof detailInclude }>;
type CategoryNode = { id: string; parentId: string | null; status: CatalogStatus };

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly inventory: InventoryService,
  ) {}

  // ---------- Units ----------

  async listUnits(query: UnitListQueryDto): Promise<UnitResponse[]> {
    const units = await this.prisma.productUnit.findMany({
      where: query.includeInactive ? {} : { isActive: true },
      orderBy: [{ isSystem: 'desc' }, { createdAt: 'asc' }],
      select: unitSelect,
    });
    return units;
  }

  async createUnit(staff: StaffContext, dto: CreateUnitDto): Promise<UnitResponse> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const unit = await tx.productUnit.create({ data: { code: dto.code, nameAr: dto.nameAr, nameEn: dto.nameEn }, select: unitSelect });
        await this.record(tx, staff, 'CATALOG_UNIT_CREATED', 'product_unit', unit.id, null, { code: unit.code });
        return unit;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('A unit with this code already exists');
      throw error;
    }
  }

  async updateUnit(staff: StaffContext, id: string, dto: UpdateUnitDto): Promise<UnitResponse> {
    return this.prisma.$transaction(async (tx) => {
      const unit = await tx.productUnit.findUnique({ where: { id } });
      if (!unit) throw new NotFoundException('Unit not found');
      if (unit.isSystem) throw new ConflictException('System units cannot be changed');
      if (dto.isActive === false && unit.isActive) {
        const inUse = await tx.product.count({ where: { baseUnitId: id, status: CatalogStatus.ACTIVE } });
        if (inUse > 0) throw new ConflictException('This unit is the base unit of active products');
      }
      const updated = await tx.productUnit.update({
        where: { id },
        data: { nameAr: dto.nameAr, nameEn: dto.nameEn, isActive: dto.isActive },
        select: unitSelect,
      });
      await this.record(tx, staff, 'CATALOG_UNIT_UPDATED', 'product_unit', id, null, { changed: Object.keys(dto) });
      return updated;
    });
  }

  // ---------- Categories ----------

  async listCategories(staff: StaffContext, query: CategoryListQueryDto): Promise<CategoryResponse[]> {
    assertBranch(staff, query.branchId);
    const rows = await this.prisma.productCategory.findMany({
      where: {
        branchId: query.branchId,
        ...(query.includeArchived ? {} : { status: CatalogStatus.ACTIVE }),
        ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}),
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        _count: {
          select: {
            products: { where: { status: CatalogStatus.ACTIVE } },
            children: { where: { status: CatalogStatus.ACTIVE } },
          },
        },
      },
    });
    return rows.map((row) => ({
      id: row.id, branchId: row.branchId, parentId: row.parentId, name: row.name, sortOrder: row.sortOrder,
      status: row.status, productCount: row._count.products, childCount: row._count.children, updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async createCategory(staff: StaffContext, dto: CreateCategoryDto): Promise<CategoryResponse> {
    assertBranch(staff, dto.branchId);
    return this.prisma.$transaction(async (tx) => {
      await this.requireBranch(tx, dto.branchId);
      const nodes = await this.categoryNodes(tx, dto.branchId);
      const parentId = dto.parentId ?? null;
      if (parentId) this.assertUsableParent(nodes, parentId, null);
      if (parentId && this.depthOf(nodes, parentId) + 1 > MAX_CATEGORY_DEPTH) {
        throw new BadRequestException(`Categories can be nested at most ${MAX_CATEGORY_DEPTH} levels deep`);
      }
      await this.assertSiblingNameFree(tx, dto.branchId, parentId, dto.name, null);
      const category = await tx.productCategory.create({
        data: { branchId: dto.branchId, parentId, name: dto.name, sortOrder: dto.sortOrder ?? 0 },
      });
      await this.record(tx, staff, 'PRODUCT_CATEGORY_CREATED', 'product_category', category.id, dto.branchId, { name: category.name, parentId });
      return this.categoryResponse(category, 0, 0);
    });
  }

  async updateCategory(staff: StaffContext, id: string, dto: UpdateCategoryDto): Promise<CategoryResponse> {
    return this.prisma.$transaction(async (tx) => {
      const category = await tx.productCategory.findUnique({ where: { id } });
      if (!category) throw new NotFoundException('Category not found');
      assertBranch(staff, category.branchId);
      if (category.status !== CatalogStatus.ACTIVE) throw new ConflictException('Archived categories cannot be changed');
      const parentId = dto.parentId === undefined ? category.parentId : dto.parentId;
      if (dto.parentId !== undefined && parentId !== category.parentId) {
        const nodes = await this.categoryNodes(tx, category.branchId);
        if (parentId) {
          this.assertUsableParent(nodes, parentId, id);
          if (this.depthOf(nodes, parentId) + 1 + this.heightOf(nodes, id) > MAX_CATEGORY_DEPTH) {
            throw new BadRequestException(`Categories can be nested at most ${MAX_CATEGORY_DEPTH} levels deep`);
          }
        }
      }
      const name = dto.name ?? category.name;
      if (dto.name !== undefined || dto.parentId !== undefined) await this.assertSiblingNameFree(tx, category.branchId, parentId, name, id);
      const updated = await tx.productCategory.update({ where: { id }, data: { name, parentId, sortOrder: dto.sortOrder } });
      await this.record(tx, staff, 'PRODUCT_CATEGORY_UPDATED', 'product_category', id, category.branchId, { changed: Object.keys(dto), parentId });
      return this.categoryWithCounts(tx, updated);
    });
  }

  async archiveCategory(staff: StaffContext, id: string): Promise<CategoryResponse> {
    return this.prisma.$transaction(async (tx) => {
      const category = await tx.productCategory.findUnique({ where: { id } });
      if (!category) throw new NotFoundException('Category not found');
      assertBranch(staff, category.branchId);
      if (category.status === CatalogStatus.ARCHIVED) throw new ConflictException('Category is already archived');
      const [products, children] = await Promise.all([
        tx.product.count({ where: { categoryId: id, status: CatalogStatus.ACTIVE } }),
        tx.productCategory.count({ where: { parentId: id, status: CatalogStatus.ACTIVE } }),
      ]);
      if (products > 0) throw new ConflictException('Move or archive the products in this category first');
      if (children > 0) throw new ConflictException('Move or archive the sub-categories of this category first');
      const updated = await tx.productCategory.update({ where: { id }, data: { status: CatalogStatus.ARCHIVED } });
      await this.record(tx, staff, 'PRODUCT_CATEGORY_ARCHIVED', 'product_category', id, category.branchId, { name: category.name });
      return this.categoryResponse(updated, 0, 0);
    });
  }

  // ---------- Products ----------

  async listProducts(staff: StaffContext, query: ProductListQueryDto): Promise<ProductPageResponse> {
    assertBranch(staff, query.branchId);
    let categoryIds: string[] | undefined;
    if (query.categoryId) {
      const nodes = await this.categoryNodes(this.prisma, query.branchId);
      if (!nodes.some((node) => node.id === query.categoryId)) throw new BadRequestException('Unknown category for this branch');
      categoryIds = this.subtreeIds(nodes, query.categoryId);
    }
    let stockIds: string[] | undefined;
    if (query.stock) {
      if (!hasPermission(staff, 'stock.read', query.branchId)) throw new ForbiddenException('Stock filters need stock.read');
      stockIds = await this.inventory.lowStockProductIds(this.prisma, query.branchId, query.stock === 'ATTENTION' ? undefined : query.stock);
    }
    const search = query.search?.trim();
    const where: Prisma.ProductWhereInput = {
      branchId: query.branchId,
      ...(stockIds ? { id: { in: stockIds } } : {}),
      status: query.status ?? CatalogStatus.ACTIVE,
      ...(categoryIds ? { categoryId: { in: categoryIds } } : {}),
      ...(search
        ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { code: { contains: search, mode: 'insensitive' } },
            { barcodes: { some: { activeValue: search } } },
          ],
        }
        : {}),
    };
    const { page, pageSize, skip, take } = pageWindow(query);
    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({ where, include: listInclude, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip, take }),
      this.prisma.product.count({ where }),
    ]);
    const showStock = hasPermission(staff, 'stock.read', query.branchId);
    return pageResult(rows.map((row) => this.listItem(row, showStock)), total, page, pageSize);
  }

  async getProduct(staff: StaffContext, id: string): Promise<ProductDetailResponse> {
    const row = await this.prisma.product.findUnique({ where: { id }, include: detailInclude });
    if (!row) throw new NotFoundException('Product not found');
    assertBranch(staff, row.branchId);
    return this.detail(row, hasPermission(staff, 'stock.read', row.branchId));
  }

  async createProduct(staff: StaffContext, dto: CreateProductDto): Promise<ProductDetailResponse> {
    assertBranch(staff, dto.branchId);
    const id = await this.prisma.$transaction(async (tx) => {
      const branch = await this.requireBranch(tx, dto.branchId);
      const categoryId = dto.categoryId ?? null;
      if (categoryId) await this.requireActiveCategory(tx, dto.branchId, categoryId);
      const options = await this.resolveUnits(tx, dto.baseUnitId, dto.unitOptions ?? []);
      const product = await tx.product.create({
        data: {
          branchId: dto.branchId,
          categoryId,
          name: dto.name,
          description: dto.description ?? null,
          code: dto.code ?? null,
          price: new Prisma.Decimal(dto.price),
          currency: branch.currency,
          baseUnitId: dto.baseUnitId,
          showInPos: dto.showInPos ?? true,
          showInStore: dto.showInStore ?? false,
          unitOptions: { create: options },
        },
      });
      await this.record(tx, staff, 'PRODUCT_CREATED', 'product', product.id, dto.branchId, {
        name: product.name, price: fmt(product.price), currency: product.currency, categoryId, baseUnitId: dto.baseUnitId,
        unitOptions: options.length, showInPos: product.showInPos, showInStore: product.showInStore,
      });
      return product.id;
    });
    return this.getProduct(staff, id);
  }

  async updateProduct(staff: StaffContext, id: string, dto: UpdateProductDto): Promise<ProductDetailResponse> {
    await this.prisma.$transaction(async (tx) => {
      const product = await this.productForWrite(tx, staff, id);
      if (product.status !== CatalogStatus.ACTIVE) throw new ConflictException('Restore the product before changing it');
      if (dto.categoryId) await this.requireActiveCategory(tx, product.branchId, dto.categoryId);
      const baseUnitId = dto.baseUnitId ?? product.baseUnitId;
      let options: { unitId: string; factor: Prisma.Decimal; forSale: boolean; forPurchase: boolean }[] | null = null;
      if (dto.unitOptions !== undefined) {
        options = await this.resolveUnits(tx, baseUnitId, dto.unitOptions);
      } else if (dto.baseUnitId !== undefined) {
        await this.resolveUnits(tx, baseUnitId, []);
        const clash = await tx.productUnitOption.count({ where: { productId: id, unitId: baseUnitId } });
        if (clash > 0) throw new BadRequestException('The base unit cannot also be an extra unit');
      }
      await tx.product.update({
        where: { id },
        data: {
          name: dto.name,
          description: dto.description,
          code: dto.code,
          categoryId: dto.categoryId,
          price: dto.price === undefined ? undefined : new Prisma.Decimal(dto.price),
          baseUnitId: dto.baseUnitId,
          showInPos: dto.showInPos,
          showInStore: dto.showInStore,
        },
      });
      if (options) {
        await tx.productUnitOption.deleteMany({ where: { productId: id } });
        if (options.length > 0) await tx.productUnitOption.createMany({ data: options.map((option) => ({ ...option, productId: id })) });
      }
      const data: Record<string, Prisma.InputJsonValue | null> = { changed: Object.keys(dto) };
      if (dto.price !== undefined) {
        data.previousPrice = fmt(product.price);
        data.price = fmt(new Prisma.Decimal(dto.price));
      }
      await this.record(tx, staff, 'PRODUCT_UPDATED', 'product', id, product.branchId, data);
    });
    return this.getProduct(staff, id);
  }

  async archiveProduct(staff: StaffContext, id: string): Promise<ProductDetailResponse> {
    return this.setProductStatus(staff, id, CatalogStatus.ARCHIVED);
  }

  async restoreProduct(staff: StaffContext, id: string): Promise<ProductDetailResponse> {
    return this.setProductStatus(staff, id, CatalogStatus.ACTIVE);
  }

  // ---------- Barcodes ----------

  async addBarcode(staff: StaffContext, productId: string, dto: AddBarcodeDto): Promise<ProductDetailResponse> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const product = await this.productForWrite(tx, staff, productId);
        if (product.status !== CatalogStatus.ACTIVE) throw new ConflictException('Restore the product before changing its barcodes');
        const active = await tx.productBarcode.count({ where: { productId, status: ProductBarcodeStatus.ACTIVE } });
        if (active >= MAX_ACTIVE_BARCODES) throw new ConflictException(`A product can have at most ${MAX_ACTIVE_BARCODES} active barcodes`);

        let value: string;
        let source: ProductBarcodeSource;
        let reuseReason: string | null = null;
        if (dto.generate) {
          if (dto.symbology !== 'EAN13') throw new BadRequestException('Only EAN-13 barcodes can be generated');
          if (dto.value !== undefined) throw new BadRequestException('Send either a value or generate, not both');
          value = await this.freeGeneratedValue(tx, product.branchId);
          source = ProductBarcodeSource.GENERATED;
        } else {
          if (dto.value === undefined) throw new BadRequestException('Barcode value is required');
          const checked = normalizeBarcode(dto.symbology, dto.value);
          if (!checked.ok) throw new BadRequestException(checked.reason);
          value = checked.value;
          source = ProductBarcodeSource.MANUAL;
          const owner = await tx.productBarcode.findFirst({
            where: { branchId: product.branchId, activeValue: value },
            select: { product: { select: { name: true } } },
          });
          if (owner) throw new ConflictException(`This barcode is already assigned to «${owner.product.name}» in this branch`);
          const usedBefore = await tx.productBarcode.count({
            where: { branchId: product.branchId, value, status: ProductBarcodeStatus.RETIRED },
          });
          if (usedBefore > 0) {
            if (!dto.reuseReason) throw new ConflictException('This barcode was used before in this branch; give a reason to reuse it');
            reuseReason = dto.reuseReason;
          }
        }

        const barcode = await tx.productBarcode.create({
          data: { branchId: product.branchId, productId, value, activeValue: value, symbology: dto.symbology, source, reuseReason },
        });
        await this.record(tx, staff, reuseReason ? 'PRODUCT_BARCODE_REUSED' : 'PRODUCT_BARCODE_ASSIGNED', 'product', productId, product.branchId, {
          barcodeId: barcode.id, symbology: barcode.symbology, value, source, reuseReason,
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('This barcode is already assigned in this branch');
      throw error;
    }
    return this.getProduct(staff, productId);
  }

  async retireBarcode(staff: StaffContext, productId: string, barcodeId: string, dto: RetireBarcodeDto): Promise<ProductDetailResponse> {
    await this.prisma.$transaction(async (tx) => {
      const product = await this.productForWrite(tx, staff, productId);
      const barcode = await tx.productBarcode.findFirst({ where: { id: barcodeId, productId } });
      if (!barcode) throw new NotFoundException('Barcode not found');
      if (barcode.status !== ProductBarcodeStatus.ACTIVE) throw new ConflictException('Barcode is already retired');
      await tx.productBarcode.update({
        where: { id: barcodeId },
        data: { status: ProductBarcodeStatus.RETIRED, activeValue: null, retiredAt: new Date(), retireReason: dto.reason ?? null },
      });
      await this.record(tx, staff, 'PRODUCT_BARCODE_RETIRED', 'product', productId, product.branchId, {
        barcodeId, value: barcode.value, reason: dto.reason ?? null,
      });
    });
    return this.getProduct(staff, productId);
  }

  // ---------- Images ----------

  async addImage(staff: StaffContext, productId: string, dto: AddProductImageDto): Promise<ProductDetailResponse> {
    const checked = decodeImage(dto.contentType, dto.dataBase64);
    if (!checked.ok) throw new BadRequestException(checked.reason);
    await this.prisma.$transaction(async (tx) => {
      const product = await this.productForWrite(tx, staff, productId);
      if (product.status !== CatalogStatus.ACTIVE) throw new ConflictException('Restore the product before changing its images');
      const count = await tx.productImage.count({ where: { productId } });
      if (count >= MAX_IMAGES_PER_PRODUCT) throw new ConflictException(`A product can have at most ${MAX_IMAGES_PER_PRODUCT} images`);
      const image = await tx.productImage.create({
        data: { productId, position: count, contentType: dto.contentType, byteSize: checked.bytes.length, data: new Uint8Array(checked.bytes) },
        select: { id: true },
      });
      await this.record(tx, staff, 'PRODUCT_IMAGE_ADDED', 'product', productId, product.branchId, {
        imageId: image.id, contentType: dto.contentType, byteSize: checked.bytes.length, position: count,
      });
    });
    return this.getProduct(staff, productId);
  }

  async getImage(staff: StaffContext, productId: string, imageId: string): Promise<ProductImageDataResponse> {
    const image = await this.prisma.productImage.findFirst({
      where: { id: imageId, productId },
      select: { id: true, contentType: true, data: true, product: { select: { branchId: true } } },
    });
    if (!image) throw new NotFoundException('Image not found');
    assertBranch(staff, image.product.branchId);
    return { id: image.id, contentType: image.contentType, dataBase64: Buffer.from(image.data).toString('base64') };
  }

  async reorderImages(staff: StaffContext, productId: string, dto: ReorderProductImagesDto): Promise<ProductDetailResponse> {
    await this.prisma.$transaction(async (tx) => {
      const product = await this.productForWrite(tx, staff, productId);
      const current = await tx.productImage.findMany({ where: { productId }, select: { id: true } });
      const known = new Set(current.map((image) => image.id));
      if (dto.imageIds.length !== known.size || !dto.imageIds.every((imageId) => known.has(imageId))) {
        throw new BadRequestException('Send every image of the product exactly once');
      }
      for (const [position, imageId] of dto.imageIds.entries()) {
        await tx.productImage.update({ where: { id: imageId }, data: { position } });
      }
      await this.record(tx, staff, 'PRODUCT_IMAGES_REORDERED', 'product', productId, product.branchId, { imageIds: dto.imageIds });
    });
    return this.getProduct(staff, productId);
  }

  async removeImage(staff: StaffContext, productId: string, imageId: string): Promise<ProductDetailResponse> {
    await this.prisma.$transaction(async (tx) => {
      const product = await this.productForWrite(tx, staff, productId);
      const image = await tx.productImage.findFirst({ where: { id: imageId, productId }, select: { id: true, position: true } });
      if (!image) throw new NotFoundException('Image not found');
      await tx.productImage.delete({ where: { id: imageId } });
      const rest = await tx.productImage.findMany({ where: { productId }, orderBy: { position: 'asc' }, select: { id: true } });
      for (const [position, rest_] of rest.entries()) await tx.productImage.update({ where: { id: rest_.id }, data: { position } });
      await this.record(tx, staff, 'PRODUCT_IMAGE_REMOVED', 'product', productId, product.branchId, { imageId, position: image.position });
    });
    return this.getProduct(staff, productId);
  }

  // ---------- Helpers ----------

  private async setProductStatus(staff: StaffContext, id: string, status: CatalogStatus): Promise<ProductDetailResponse> {
    await this.prisma.$transaction(async (tx) => {
      const product = await this.productForWrite(tx, staff, id);
      if (product.status === status) {
        throw new ConflictException(status === CatalogStatus.ARCHIVED ? 'Product is already archived' : 'Product is already active');
      }
      await tx.product.update({ where: { id }, data: { status } });
      await this.record(tx, staff, status === CatalogStatus.ARCHIVED ? 'PRODUCT_ARCHIVED' : 'PRODUCT_RESTORED', 'product', id, product.branchId, {
        name: product.name,
      });
    });
    return this.getProduct(staff, id);
  }

  private async productForWrite(tx: Tx, staff: StaffContext, id: string) {
    const product = await tx.product.findUnique({ where: { id } });
    if (!product) throw new NotFoundException('Product not found');
    assertBranch(staff, product.branchId);
    return product;
  }

  private async requireBranch(tx: Tx, branchId: string) {
    const branch = await tx.branch.findUnique({ where: { id: branchId }, select: { id: true, currency: true, isActive: true } });
    if (!branch) throw new BadRequestException('Unknown branchId');
    if (!branch.isActive) throw new ConflictException('Branch is inactive');
    return branch;
  }

  private async requireActiveCategory(tx: Tx, branchId: string, categoryId: string): Promise<void> {
    const category = await tx.productCategory.findUnique({ where: { id: categoryId }, select: { branchId: true, status: true } });
    if (!category || category.branchId !== branchId) throw new BadRequestException('Category must belong to the same branch');
    if (category.status !== CatalogStatus.ACTIVE) throw new BadRequestException('Category is archived');
  }

  private async resolveUnits(tx: Tx, baseUnitId: string, options: ProductUnitOptionDto[]) {
    const ids = [baseUnitId, ...options.map((option) => option.unitId)];
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Each unit can appear once; the base unit cannot also be an extra unit');
    const units = await tx.productUnit.findMany({ where: { id: { in: ids }, isActive: true }, select: { id: true } });
    if (units.length !== ids.length) throw new BadRequestException('Unknown or inactive unit');
    return options.map((option) => {
      const factor = new Prisma.Decimal(option.factor);
      if (factor.lte(0)) throw new BadRequestException('Unit factor must be greater than zero');
      return { unitId: option.unitId, factor, forSale: option.forSale, forPurchase: option.forPurchase };
    });
  }

  private async freeGeneratedValue(tx: Tx, branchId: string): Promise<string> {
    for (let attempt = 0; attempt < GENERATE_ATTEMPTS; attempt += 1) {
      const value = generateInStoreEan13();
      const taken = await tx.productBarcode.count({ where: { branchId, value } });
      if (taken === 0) return value;
    }
    throw new ConflictException('Could not generate a free barcode; try again');
  }

  private async categoryNodes(db: Pick<Tx, 'productCategory'>, branchId: string): Promise<CategoryNode[]> {
    return db.productCategory.findMany({ where: { branchId }, select: { id: true, parentId: true, status: true } });
  }

  private assertUsableParent(nodes: CategoryNode[], parentId: string, selfId: string | null): void {
    const parent = nodes.find((node) => node.id === parentId);
    if (!parent) throw new BadRequestException('Parent category must belong to the same branch');
    if (parent.status !== CatalogStatus.ACTIVE) throw new BadRequestException('Parent category is archived');
    if (selfId && (parentId === selfId || this.subtreeIds(nodes, selfId).includes(parentId))) {
      throw new BadRequestException('A category cannot be moved under itself or its sub-categories');
    }
  }

  // Levels from the root down to this category (a root category has depth 1).
  private depthOf(nodes: CategoryNode[], id: string): number {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    let depth = 0;
    let current = byId.get(id);
    while (current && depth <= nodes.length) {
      depth += 1;
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    return depth;
  }

  // Levels in the subtree under and including this category.
  private heightOf(nodes: CategoryNode[], id: string): number {
    const children = nodes.filter((node) => node.parentId === id && node.status === CatalogStatus.ACTIVE);
    return 1 + Math.max(0, ...children.map((child) => this.heightOf(nodes, child.id)));
  }

  private subtreeIds(nodes: CategoryNode[], rootId: string): string[] {
    const out = [rootId];
    for (let i = 0; i < out.length; i += 1) {
      for (const node of nodes) if (node.parentId === out[i] && !out.includes(node.id)) out.push(node.id);
    }
    return out;
  }

  private async assertSiblingNameFree(tx: Tx, branchId: string, parentId: string | null, name: string, selfId: string | null): Promise<void> {
    const clash = await tx.productCategory.findFirst({
      where: {
        branchId, parentId, status: CatalogStatus.ACTIVE, name: { equals: name, mode: 'insensitive' },
        ...(selfId ? { id: { not: selfId } } : {}),
      },
      select: { id: true },
    });
    if (clash) throw new ConflictException('A category with this name already exists here');
  }

  private async categoryWithCounts(tx: Tx, category: { id: string; branchId: string; parentId: string | null; name: string; sortOrder: number; status: CatalogStatus; updatedAt: Date }) {
    const [products, children] = await Promise.all([
      tx.product.count({ where: { categoryId: category.id, status: CatalogStatus.ACTIVE } }),
      tx.productCategory.count({ where: { parentId: category.id, status: CatalogStatus.ACTIVE } }),
    ]);
    return this.categoryResponse(category, products, children);
  }

  private categoryResponse(
    category: { id: string; branchId: string; parentId: string | null; name: string; sortOrder: number; status: CatalogStatus; updatedAt: Date },
    productCount: number,
    childCount: number,
  ): CategoryResponse {
    return {
      id: category.id, branchId: category.branchId, parentId: category.parentId, name: category.name, sortOrder: category.sortOrder,
      status: category.status, productCount, childCount, updatedAt: category.updatedAt.toISOString(),
    };
  }

  private listItem(row: ListRow, showStock: boolean): ProductListItem {
    const active = row.barcodes.filter((barcode) => !('status' in barcode) || barcode.status === ProductBarcodeStatus.ACTIVE);
    return {
      id: row.id,
      branchId: row.branchId,
      name: row.name,
      code: row.code,
      price: fmt(row.price),
      currency: row.currency,
      category: row.category,
      baseUnit: row.baseUnit,
      showInPos: row.showInPos,
      showInStore: row.showInStore,
      status: row.status,
      primaryImageId: row.images[0]?.id ?? null,
      imageCount: row.images.length,
      barcodes: active.map((barcode) => ({ id: barcode.id, value: barcode.value, symbology: barcode.symbology })),
      ...(showStock ? { stock: row.stock ? stockSummary(row.stock) : null } : {}),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private detail(row: DetailRow, showStock: boolean): ProductDetailResponse {
    const history: BarcodeResponse[] = row.barcodes.map((barcode) => ({
      id: barcode.id, value: barcode.value, symbology: barcode.symbology, source: barcode.source, status: barcode.status,
      reuseReason: barcode.reuseReason, retireReason: barcode.retireReason, createdAt: barcode.createdAt.toISOString(),
      retiredAt: barcode.retiredAt?.toISOString() ?? null,
    }));
    return {
      ...this.listItem(row, showStock),
      description: row.description,
      unitOptions: row.unitOptions.map((option) => ({
        unit: option.unit, factor: option.factor.toFixed(3), forSale: option.forSale, forPurchase: option.forPurchase,
      })),
      images: row.images,
      barcodeHistory: history.filter((barcode) => barcode.status === ProductBarcodeStatus.RETIRED),
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async record(
    tx: Tx,
    staff: StaffContext,
    action: string,
    entity: string,
    entityId: string,
    branchId: string | null,
    data: Prisma.InputJsonValue,
  ): Promise<void> {
    await this.audit.record({ action, entity, entityId, actorUserId: staff.userId, actorRoles: staff.roles, branchId, data }, tx);
  }
}
