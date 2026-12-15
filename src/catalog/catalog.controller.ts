import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentStaff, RequirePermission } from '../auth/decorators';
import type { StaffContext } from '../auth/staff-scope';
import {
  AddBarcodeDto,
  AddProductImageDto,
  CategoryListQueryDto,
  CreateCategoryDto,
  CreateProductDto,
  CreateUnitDto,
  ProductListQueryDto,
  ReorderProductImagesDto,
  RetireBarcodeDto,
  UnitListQueryDto,
  UpdateCategoryDto,
  UpdateProductDto,
  UpdateUnitDto,
} from './catalog.dto';
import type {
  CategoryResponse,
  ProductDetailResponse,
  ProductImageDataResponse,
  ProductPageResponse,
  UnitResponse,
} from './catalog.response';
import { CatalogService } from './catalog.service';

// Every action has its own permission; branch scope is checked in CatalogService.

@Controller('catalog/units')
export class CatalogUnitsController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  @RequirePermission('product.read', { scope: 'branch' })
  list(@Query() query: UnitListQueryDto): Promise<UnitResponse[]> {
    return this.catalog.listUnits(query);
  }

  @Post()
  @RequirePermission('unit.manage', { scope: 'org' })
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreateUnitDto): Promise<UnitResponse> {
    return this.catalog.createUnit(staff, dto);
  }

  @Patch(':id')
  @RequirePermission('unit.manage', { scope: 'org' })
  update(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUnitDto): Promise<UnitResponse> {
    return this.catalog.updateUnit(staff, id, dto);
  }
}

@Controller('catalog/categories')
export class CatalogCategoriesController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  @RequirePermission('product.read', { scope: 'branch' })
  list(@CurrentStaff() staff: StaffContext, @Query() query: CategoryListQueryDto): Promise<CategoryResponse[]> {
    return this.catalog.listCategories(staff, query);
  }

  @Post()
  @RequirePermission('category.manage', { scope: 'branch' })
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreateCategoryDto): Promise<CategoryResponse> {
    return this.catalog.createCategory(staff, dto);
  }

  @Patch(':id')
  @RequirePermission('category.manage', { scope: 'branch' })
  update(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCategoryDto): Promise<CategoryResponse> {
    return this.catalog.updateCategory(staff, id, dto);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('category.manage', { scope: 'branch' })
  archive(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<CategoryResponse> {
    return this.catalog.archiveCategory(staff, id);
  }
}

@Controller('catalog/products')
export class CatalogProductsController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  @RequirePermission('product.read', { scope: 'branch' })
  list(@CurrentStaff() staff: StaffContext, @Query() query: ProductListQueryDto): Promise<ProductPageResponse> {
    return this.catalog.listProducts(staff, query);
  }

  @Get(':id')
  @RequirePermission('product.read', { scope: 'branch' })
  get(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<ProductDetailResponse> {
    return this.catalog.getProduct(staff, id);
  }

  @Post()
  @RequirePermission('product.create', { scope: 'branch' })
  create(@CurrentStaff() staff: StaffContext, @Body() dto: CreateProductDto): Promise<ProductDetailResponse> {
    return this.catalog.createProduct(staff, dto);
  }

  @Patch(':id')
  @RequirePermission('product.update', { scope: 'branch' })
  update(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProductDto): Promise<ProductDetailResponse> {
    return this.catalog.updateProduct(staff, id, dto);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('product.delete', { scope: 'branch' })
  archive(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<ProductDetailResponse> {
    return this.catalog.archiveProduct(staff, id);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('product.delete', { scope: 'branch' })
  restore(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string): Promise<ProductDetailResponse> {
    return this.catalog.restoreProduct(staff, id);
  }

  @Post(':id/barcodes')
  @RequirePermission('product.update', { scope: 'branch' })
  addBarcode(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddBarcodeDto): Promise<ProductDetailResponse> {
    return this.catalog.addBarcode(staff, id, dto);
  }

  @Post(':id/barcodes/:barcodeId/retire')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('product.update', { scope: 'branch' })
  retireBarcode(
    @CurrentStaff() staff: StaffContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('barcodeId', ParseUUIDPipe) barcodeId: string,
    @Body() dto: RetireBarcodeDto,
  ): Promise<ProductDetailResponse> {
    return this.catalog.retireBarcode(staff, id, barcodeId, dto);
  }

  @Post(':id/images')
  @RequirePermission('product.update', { scope: 'branch' })
  addImage(@CurrentStaff() staff: StaffContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddProductImageDto): Promise<ProductDetailResponse> {
    return this.catalog.addImage(staff, id, dto);
  }

  @Put(':id/images/order')
  @RequirePermission('product.update', { scope: 'branch' })
  reorderImages(
    @CurrentStaff() staff: StaffContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReorderProductImagesDto,
  ): Promise<ProductDetailResponse> {
    return this.catalog.reorderImages(staff, id, dto);
  }

  @Get(':id/images/:imageId')
  @RequirePermission('product.read', { scope: 'branch' })
  getImage(
    @CurrentStaff() staff: StaffContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
  ): Promise<ProductImageDataResponse> {
    return this.catalog.getImage(staff, id, imageId);
  }

  @Delete(':id/images/:imageId')
  @RequirePermission('product.update', { scope: 'branch' })
  removeImage(
    @CurrentStaff() staff: StaffContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
  ): Promise<ProductDetailResponse> {
    return this.catalog.removeImage(staff, id, imageId);
  }
}
