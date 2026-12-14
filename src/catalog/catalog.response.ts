import type { BarcodeSymbology, CatalogStatus, ProductBarcodeSource, ProductBarcodeStatus } from '@prisma/client';
import type { PageResult } from '../common/pagination';
import type { StockSummary } from './inventory.rules';

export interface UnitResponse {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  isSystem: boolean;
  isActive: boolean;
}

export interface CategoryResponse {
  id: string;
  branchId: string;
  parentId: string | null;
  name: string;
  sortOrder: number;
  status: CatalogStatus;
  productCount: number;
  childCount: number;
  updatedAt: string;
}

export interface BarcodeResponse {
  id: string;
  value: string;
  symbology: BarcodeSymbology;
  source: ProductBarcodeSource;
  status: ProductBarcodeStatus;
  reuseReason: string | null;
  retireReason: string | null;
  createdAt: string;
  retiredAt: string | null;
}

export interface ProductImageInfo {
  id: string;
  position: number;
  contentType: string;
  byteSize: number;
}

export interface ProductImageDataResponse {
  id: string;
  contentType: string;
  dataBase64: string;
}

export interface ProductListItem {
  id: string;
  branchId: string;
  name: string;
  code: string | null;
  price: string;
  currency: string;
  category: { id: string; name: string } | null;
  baseUnit: UnitResponse;
  showInPos: boolean;
  showInStore: boolean;
  status: CatalogStatus;
  primaryImageId: string | null;
  imageCount: number;
  barcodes: { id: string; value: string; symbology: BarcodeSymbology }[];
  // Present only for callers with stock.read in the branch; null means stock is not tracked yet.
  stock?: StockSummary | null;
  updatedAt: string;
}

export interface ProductUnitOptionResponse {
  unit: UnitResponse;
  factor: string;
  forSale: boolean;
  forPurchase: boolean;
}

export interface ProductDetailResponse extends ProductListItem {
  description: string | null;
  unitOptions: ProductUnitOptionResponse[];
  images: ProductImageInfo[];
  barcodeHistory: BarcodeResponse[];
  createdAt: string;
}

export type ProductPageResponse = PageResult<ProductListItem>;
