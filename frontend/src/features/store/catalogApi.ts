import { apiRequest } from '../../api/client';

export type CatalogStatus = 'ACTIVE' | 'ARCHIVED';
export type BarcodeSymbology = 'EAN13' | 'UPCA' | 'CODE128' | 'QR';

export type StockStatus = 'IN_STOCK' | 'LOW' | 'OUT';
export type StockSummary = { quantity: string; lowStockThreshold: string | null; status: StockStatus };
export type StockReason = 'OPENING' | 'RECEIVED' | 'COUNT_CORRECTION' | 'DAMAGED' | 'EXPIRED' | 'LOST' | 'RETURNED' | 'OTHER'
  // Written by the sale, purchase and transfer themselves; nobody picks these in the stock form.
  | 'SALE' | 'SALE_CANCELLED' | 'PURCHASE_CANCELLED' | 'TRANSFER_OUT' | 'TRANSFER_IN';
export type StockMovement = {
  id: string;
  reason: StockReason;
  delta: string;
  balanceAfter: string;
  note: string | null;
  actor: { id: string; name: string | null };
  createdAt: string;
};
export type StockFilter = 'LOW' | 'OUT' | 'ATTENTION';

export type Unit = { id: string; code: string; nameAr: string; nameEn: string; isSystem: boolean; isActive: boolean };

export type Category = {
  id: string;
  branchId: string;
  parentId: string | null;
  name: string;
  sortOrder: number;
  status: CatalogStatus;
  productCount: number;
  childCount: number;
  updatedAt: string;
};

export type ProductListItem = {
  id: string;
  branchId: string;
  name: string;
  code: string | null;
  price: string;
  currency: string;
  category: { id: string; name: string } | null;
  baseUnit: Unit;
  showInPos: boolean;
  showInStore: boolean;
  status: CatalogStatus;
  primaryImageId: string | null;
  imageCount: number;
  barcodes: { id: string; value: string; symbology: BarcodeSymbology }[];
  // Only present with stock.read; null = stock not tracked yet.
  stock?: StockSummary | null;
  updatedAt: string;
};

export type Barcode = {
  id: string;
  value: string;
  symbology: BarcodeSymbology;
  source: 'MANUAL' | 'GENERATED';
  status: 'ACTIVE' | 'RETIRED';
  reuseReason: string | null;
  retireReason: string | null;
  createdAt: string;
  retiredAt: string | null;
};

export type ProductDetail = ProductListItem & {
  description: string | null;
  unitOptions: { unit: Unit; factor: string; forSale: boolean; forPurchase: boolean }[];
  images: { id: string; position: number; contentType: string; byteSize: number }[];
  barcodeHistory: Barcode[];
  createdAt: string;
};

export type ProductPage = { items: ProductListItem[]; total: number; page: number; pageSize: number };

export type ProductInput = {
  name: string;
  description: string | null;
  code: string | null;
  categoryId: string | null;
  price: string;
  baseUnitId: string;
  unitOptions: { unitId: string; factor: string; forSale: boolean; forPurchase: boolean }[];
  showInPos: boolean;
  showInStore: boolean;
};

const json = (body: unknown) => ({ body });
const q = encodeURIComponent;

export const catalogApi = {
  units: () => apiRequest<Unit[]>('/catalog/units'),
  categories: (branchId: string, search = '') =>
    apiRequest<Category[]>(`/catalog/categories?branchId=${q(branchId)}${search ? `&search=${q(search)}` : ''}`),
  createCategory: (body: { branchId: string; name: string; parentId: string | null; sortOrder: number }) =>
    apiRequest<Category>('/catalog/categories', { method: 'POST', ...json(body) }),
  updateCategory: (id: string, body: { name: string; parentId: string | null; sortOrder: number }) =>
    apiRequest<Category>(`/catalog/categories/${q(id)}`, { method: 'PATCH', ...json(body) }),
  archiveCategory: (id: string) => apiRequest<Category>(`/catalog/categories/${q(id)}/archive`, { method: 'POST' }),
  products: (branchId: string, options: { search?: string; categoryId?: string; status?: CatalogStatus; stock?: StockFilter; page?: number }) => {
    const params = new URLSearchParams({ branchId, pageSize: '50', page: String(options.page ?? 1) });
    if (options.search) params.set('search', options.search);
    if (options.categoryId) params.set('categoryId', options.categoryId);
    if (options.status) params.set('status', options.status);
    if (options.stock) params.set('stock', options.stock);
    return apiRequest<ProductPage>(`/catalog/products?${params.toString()}`);
  },
  product: (id: string) => apiRequest<ProductDetail>(`/catalog/products/${q(id)}`),
  createProduct: (branchId: string, body: ProductInput) =>
    apiRequest<ProductDetail>('/catalog/products', { method: 'POST', ...json({ branchId, ...body }) }),
  updateProduct: (id: string, body: Partial<ProductInput>) =>
    apiRequest<ProductDetail>(`/catalog/products/${q(id)}`, { method: 'PATCH', ...json(body) }),
  archiveProduct: (id: string) => apiRequest<ProductDetail>(`/catalog/products/${q(id)}/archive`, { method: 'POST' }),
  restoreProduct: (id: string) => apiRequest<ProductDetail>(`/catalog/products/${q(id)}/restore`, { method: 'POST' }),
  addBarcode: (id: string, body: { symbology: BarcodeSymbology; value?: string; generate?: boolean; reuseReason?: string }) =>
    apiRequest<ProductDetail>(`/catalog/products/${q(id)}/barcodes`, { method: 'POST', ...json(body) }),
  retireBarcode: (id: string, barcodeId: string, reason?: string) =>
    apiRequest<ProductDetail>(`/catalog/products/${q(id)}/barcodes/${q(barcodeId)}/retire`, { method: 'POST', ...json(reason ? { reason } : {}) }),
  addImage: (id: string, body: { contentType: string; dataBase64: string }) =>
    apiRequest<ProductDetail>(`/catalog/products/${q(id)}/images`, { method: 'POST', ...json(body) }),
  reorderImages: (id: string, imageIds: string[]) =>
    apiRequest<ProductDetail>(`/catalog/products/${q(id)}/images/order`, { method: 'PUT', ...json({ imageIds }) }),
  removeImage: (id: string, imageId: string) =>
    apiRequest<ProductDetail>(`/catalog/products/${q(id)}/images/${q(imageId)}`, { method: 'DELETE' }),
  lowStock: (branchId: string) =>
    apiRequest<{ count: number; items: ({ productId: string; name: string } & StockSummary)[] }>(`/inventory/low-stock?branchId=${q(branchId)}`),
  movements: (id: string) =>
    apiRequest<{ items: StockMovement[]; total: number; page: number; pageSize: number }>(`/inventory/products/${q(id)}/movements?pageSize=20`),
  openStock: (id: string, body: { quantity: string; lowStockThreshold: string | null; note?: string }) =>
    apiRequest<StockSummary>(`/inventory/products/${q(id)}/opening`, { method: 'POST', ...json(body) }),
  adjustStock: (id: string, body: { delta: string; reason: StockReason; note?: string }) =>
    apiRequest<StockSummary>(`/inventory/products/${q(id)}/adjustments`, { method: 'POST', ...json(body) }),
  setThreshold: (id: string, lowStockThreshold: string | null) =>
    apiRequest<StockSummary>(`/inventory/products/${q(id)}/threshold`, { method: 'PUT', ...json({ lowStockThreshold }) }),
  image: (id: string, imageId: string) =>
    apiRequest<{ id: string; contentType: string; dataBase64: string }>(`/catalog/products/${q(id)}/images/${q(imageId)}`),
};

export function unitName(unit: Unit, isArabic: boolean): string {
  return isArabic ? unit.nameAr : unit.nameEn;
}

// Flattens the category tree in display order, with each category's depth (0 = top level).
export function categoryTree(categories: Category[]): { category: Category; depth: number }[] {
  const byParent = new Map<string | null, Category[]>();
  for (const category of categories) {
    const key = categories.some((other) => other.id === category.parentId) ? category.parentId : null;
    byParent.set(key, [...(byParent.get(key) ?? []), category]);
  }
  const out: { category: Category; depth: number }[] = [];
  const walk = (parentId: string | null, depth: number) => {
    const children = [...(byParent.get(parentId) ?? [])].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    for (const child of children) {
      out.push({ category: child, depth });
      walk(child.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}
