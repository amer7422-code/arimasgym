// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  permissions: new Set<string>(),
  auth: {
    hasPermission: (permission: string) => mocks.permissions.has(permission),
    branches: [{ id: 'b1', code: 'KRT', name: 'الخرطوم', currency: 'SDG' }],
    branchId: 'b1' as string | null,
  },
}));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {
    constructor(public status: number, message: string) { super(message); }
  },
  apiRequest: mocks.apiRequest,
}));
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => mocks.auth }));

import CategoriesPage from './CategoriesPage';
import ProductsPage from './ProductsPage';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const piece = { id: 'u1', code: 'piece', nameAr: 'قطعة', nameEn: 'Piece', isSystem: true, isActive: true };
const product = {
  id: 'p1', branchId: 'b1', name: 'قهوة', code: 'COF', price: '5000.00', currency: 'SDG', category: { id: 'c1', name: 'مشروبات' },
  baseUnit: piece, showInPos: true, showInStore: false, status: 'ACTIVE', primaryImageId: null, imageCount: 0,
  barcodes: [{ id: 'bc1', value: '4006381333931', symbology: 'EAN13' }], updatedAt: '2026-12-14T00:00:00.000Z',
};
const category = { id: 'c1', branchId: 'b1', parentId: null, name: 'مشروبات', sortOrder: 0, status: 'ACTIVE', productCount: 1, childCount: 0, updatedAt: '2026-12-14T00:00:00.000Z' };

let root: Root | undefined;
let container: HTMLDivElement | undefined;

async function render(node: React.ReactNode) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root?.render(node); });
  await act(async () => { await Promise.resolve(); });
  return container;
}

const buttonNamed = (view: HTMLElement, label: string) =>
  Array.from(view.querySelectorAll('button')).find((button) => button.getAttribute('aria-label') === label || button.textContent?.trim() === label);

beforeEach(() => {
  mocks.permissions.clear();
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string }) => {
    if (path.startsWith('/catalog/products?')) return { items: [product], total: 1, page: 1, pageSize: 50 };
    if (path === '/catalog/units') return [piece];
    if (path.startsWith('/catalog/categories?')) return [category];
    if (init?.method === 'POST') return { ...product, status: 'ARCHIVED' };
    throw new Error(`unexpected ${path}`);
  });
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  vi.restoreAllMocks();
});

describe('store products page', () => {
  it('shows the welcome card and list but hides actions the staff member may not use', async () => {
    mocks.permissions.add('product.read');
    const view = await render(<ProductsPage isArabic onOpenCategories={() => undefined} />);
    expect(view.querySelector('h1')?.textContent).toBe('إدارة المنتجات');
    expect(view.textContent).toContain('قهوة');
    expect(view.textContent).toContain('4006381333931');
    expect(buttonNamed(view, 'إضافة منتج')).toBeUndefined();
    expect(buttonNamed(view, 'تعديل: قهوة')).toBeUndefined();
    expect(buttonNamed(view, 'حذف: قهوة')).toBeUndefined();
    expect(buttonNamed(view, 'معاينة: قهوة')).toBeDefined();
    expect(buttonNamed(view, 'الفئات')).toBeDefined();
  });

  it('offers add, edit and delete with the matching permissions and archives after confirmation', async () => {
    ['product.read', 'product.create', 'product.update', 'product.delete'].forEach((permission) => mocks.permissions.add(permission));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const view = await render(<ProductsPage isArabic onOpenCategories={() => undefined} />);
    expect(buttonNamed(view, 'إضافة منتج')).toBeDefined();
    expect(buttonNamed(view, 'تعديل: قهوة')).toBeDefined();
    await act(async () => { buttonNamed(view, 'حذف: قهوة')?.click(); });
    expect(mocks.apiRequest).toHaveBeenCalledWith('/catalog/products/p1/archive', { method: 'POST' });
  });

  it('opens the product form in a dialog', async () => {
    ['product.read', 'product.create'].forEach((permission) => mocks.permissions.add(permission));
    const view = await render(<ProductsPage isArabic onOpenCategories={() => undefined} />);
    await act(async () => { buttonNamed(view, 'إضافة منتج')?.click(); });
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute('aria-label')).toBe('منتج جديد');
    expect(dialog?.textContent).toContain('احفظ المنتج أولاً لإضافة الصور والباركود.');
  });
});

describe('store categories page', () => {
  it('lists sections and hides management without category.manage', async () => {
    mocks.permissions.add('product.read');
    const view = await render(<CategoriesPage isArabic onOpenProducts={() => undefined} />);
    expect(view.querySelector('h1')?.textContent).toBe('إدارة الفئات');
    expect(view.textContent).toContain('مشروبات');
    expect(buttonNamed(view, 'إضافة قسم')).toBeUndefined();
    expect(buttonNamed(view, 'تعديل: مشروبات')).toBeUndefined();
  });

  it('lets a manager add a section', async () => {
    ['product.read', 'category.manage'].forEach((permission) => mocks.permissions.add(permission));
    const view = await render(<CategoriesPage isArabic onOpenProducts={() => undefined} />);
    await act(async () => { buttonNamed(view, 'إضافة قسم')?.click(); });
    expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('قسم جديد');
    expect(buttonNamed(view, 'حذف: مشروبات')).toBeDefined();
  });
});
