// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  permissions: new Set<string>(),
  auth: {
    hasPermission: (permission: string) => mocks.permissions.has(permission),
    user: { id: 'u1', fullName: 'كاشير أول' },
    branches: [{ id: 'b1', code: 'KRT', name: 'الخرطوم', currency: 'SDG', timezone: 'Africa/Khartoum' }],
    branchId: 'b1' as string | null,
  },
}));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {
    constructor(message: string, public status: number) { super(message); }
  },
  apiRequest: mocks.apiRequest,
}));
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => mocks.auth }));

import { ApiError } from '../../api/client';
import PosPage from './PosPage';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const HELD_KEY = 'arimas.pos.held-orders:b1';
const piece = { id: 'u1', code: 'piece', nameAr: 'قطعة', nameEn: 'Piece', isSystem: true, isActive: true };
const water = {
  id: 'p1', branchId: 'b1', name: 'مياه', code: null, price: '2500.00', currency: 'SDG', category: null,
  baseUnit: piece, showInPos: true, showInStore: false, status: 'ACTIVE', primaryImageId: null, imageCount: 0,
  barcodes: [], stock: { quantity: '5', lowStockThreshold: null, status: 'IN_STOCK' }, updatedAt: '2026-12-14T00:00:00.000Z',
};
const towel = { ...water, id: 'p2', name: 'منشفة', price: '1000.00' };

let root: Root | undefined;
let container: HTMLDivElement | undefined;
// Product data the server returns now (a held cart is resumed with these, not with what was stored).
let current: Record<string, typeof water | null> = {};
let productFailure: Error | null = null;

async function render(node: React.ReactNode) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root?.render(node); });
  await act(async () => { await Promise.resolve(); });
  return container;
}

const buttonNamed = (view: ParentNode, label: string) =>
  Array.from(view.querySelectorAll('button')).find((button) => button.getAttribute('aria-label') === label || button.textContent?.trim() === label);
const dialogNamed = (label: string) => document.querySelector(`[role="dialog"][aria-label="${label}"]`) as HTMLElement | null;
const settle = async () => { await act(async () => { await Promise.resolve(); await Promise.resolve(); }); };

beforeEach(() => {
  localStorage.clear();
  mocks.permissions.clear();
  ['pos.sell', 'product.read'].forEach((permission) => mocks.permissions.add(permission));
  current = { p1: water, p2: towel };
  productFailure = null;
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(async (path: string) => {
    if (path.startsWith('/catalog/products?')) return { items: [water, towel], total: 2, page: 1, pageSize: 50 };
    if (path.startsWith('/catalog/categories?')) return [];
    const product = /^\/catalog\/products\/([^/?]+)$/.exec(path);
    if (product) {
      if (productFailure) throw productFailure;
      const found = current[decodeURIComponent(product[1] ?? '')];
      if (!found) throw new ApiError('not found', 404);
      return found;
    }
    if (path.startsWith('/cash-sessions?')) return { items: [{ isOpen: true, openingFloat: '250.00', openedAt: '2026-12-14T08:00:00.000Z' }], total: 1, page: 1, pageSize: 1 };
    if (path.startsWith('/inventory/low-stock?')) return { count: 3, items: [] };
    throw new Error(`unexpected ${path}`);
  });
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

describe('point-of-sale menu', () => {
  it('lists only the screens the user may open, with the drawer state and low-stock count', async () => {
    ['cash.session', 'stock.read'].forEach((permission) => mocks.permissions.add(permission));
    const openOrders = vi.fn();
    const view = await render(<PosPage isArabic onOpenOrders={openOrders} />);
    await act(async () => { buttonNamed(view, 'قائمة نقطة البيع')?.click(); });
    await settle();
    const menu = dialogNamed('قائمة نقطة البيع') as HTMLElement;
    expect(menu).not.toBeNull();
    expect(buttonNamed(menu, 'الطلبات')).toBeDefined();
    // No callback, no item: products and cash are not offered to this user here.
    expect(buttonNamed(menu, 'المنتجات والتصنيفات')).toBeUndefined();
    expect(buttonNamed(menu, 'الصندوق')).toBeUndefined();
    expect(menu.textContent).toContain('الصندوق مفتوح');
    expect(menu.textContent).toContain('250.00 SDG');
    expect(menu.textContent).toContain('3 منتج مخزون منخفض');
    expect(menu.textContent).toContain('كاشير أول');
    await act(async () => { buttonNamed(menu, 'الطلبات')?.click(); });
    expect(openOrders).toHaveBeenCalledTimes(1);
    expect(dialogNamed('قائمة نقطة البيع')).toBeNull();
  });

  it('does not ask for the drawer or stock without those permissions, and closes on Escape', async () => {
    const view = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(view, 'قائمة نقطة البيع')?.click(); });
    await settle();
    const paths = mocks.apiRequest.mock.calls.map(([path]) => String(path));
    expect(paths.some((path) => path.startsWith('/cash-sessions'))).toBe(false);
    expect(paths.some((path) => path.startsWith('/inventory/low-stock'))).toBe(false);
    expect(dialogNamed('قائمة نقطة البيع')?.textContent).not.toContain('الصندوق');
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    expect(dialogNamed('قائمة نقطة البيع')).toBeNull();
  });
});

describe('held orders', () => {
  it('holds the cart on this device without calling the server, and resumes it at current prices', async () => {
    const view = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(view, 'إضافة مياه إلى السلة')?.click(); });
    await act(async () => { buttonNamed(view, 'زيادة: مياه')?.click(); });
    const before = mocks.apiRequest.mock.calls.length;
    await act(async () => { buttonNamed(view, 'تعليق الطلب')?.click(); });
    expect(mocks.apiRequest.mock.calls.length).toBe(before);
    expect(view.textContent).toContain('السلة فارغة');
    const stored = JSON.parse(localStorage.getItem(HELD_KEY) ?? '{}');
    expect(stored.orders).toHaveLength(1);
    expect(stored.orders[0]).toMatchObject({ heldBy: { id: 'u1', name: 'كاشير أول' }, lines: [{ productId: 'p1', name: 'مياه', quantity: '2' }], method: 'CASH' });

    // The price changed since the cart was held: the resumed cart uses the current one.
    current.p1 = { ...water, price: '3000.00' };
    await act(async () => { buttonNamed(view, 'قائمة نقطة البيع')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('قائمة نقطة البيع') as HTMLElement, 'الطلبات المعلقة')?.click(); });
    const dialog = dialogNamed('الطلبات المعلقة') as HTMLElement;
    expect(dialog.textContent).toContain('مياه × 2');
    await act(async () => { buttonNamed(dialog, 'استئناف')?.click(); });
    await settle();
    expect(mocks.apiRequest.mock.calls.some(([path]) => path === '/catalog/products/p1')).toBe(true);
    expect(view.textContent).toContain('6000.00 SDG');
    expect(localStorage.getItem(HELD_KEY)).toBeNull();
    expect(mocks.apiRequest.mock.calls.some(([path]) => String(path).startsWith('/pos/sales'))).toBe(false);
  });

  it.each([
    ['network failure', new Error('network unavailable')],
    ['server error', Object.assign(new Error('server error'), { status: 500 })],
  ])('keeps the held order when product verification has a temporary %s', async (_label, failure) => {
    localStorage.setItem(HELD_KEY, JSON.stringify({ version: 1, orders: [{
      id: 'h1', heldAt: '2026-12-14T10:00:00.000Z', heldBy: { id: 'u1', name: null }, member: null, discount: null, method: 'CASH', reference: '',
      lines: [{ productId: 'p1', name: 'مياه', quantity: '1' }],
    }] }));
    productFailure = failure;
    const view = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(view, 'قائمة نقطة البيع')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('قائمة نقطة البيع') as HTMLElement, 'الطلبات المعلقة')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('الطلبات المعلقة') as HTMLElement, 'استئناف')?.click(); });
    await settle();

    const stored = JSON.parse(localStorage.getItem(HELD_KEY) ?? '{}');
    expect(stored.orders).toHaveLength(1);
    expect(stored.orders[0].id).toBe('h1');
    expect(view.textContent).toContain('تعذّر التحقق من المنتجات الآن');
    expect(view.querySelector('aside')?.textContent).toContain('السلة فارغة');
  });

  it('leaves out products that can no longer be sold, and names them', async () => {
    localStorage.setItem(HELD_KEY, JSON.stringify({ version: 1, orders: [{
      id: 'h1', heldAt: '2026-12-14T10:00:00.000Z', heldBy: { id: 'u1', name: null }, member: null, discount: null, method: 'CASH', reference: '',
      lines: [{ productId: 'p1', name: 'مياه', quantity: '1' }, { productId: 'p2', name: 'منشفة', quantity: '1' }],
    }] }));
    current.p2 = null;
    const view = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(view, 'قائمة نقطة البيع')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('قائمة نقطة البيع') as HTMLElement, 'الطلبات المعلقة')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('الطلبات المعلقة') as HTMLElement, 'استئناف')?.click(); });
    await settle();
    expect(view.textContent).toContain('لم يعد متاحًا للبيع: منشفة');
    expect(view.querySelector('aside')?.textContent).toContain('مياه');
  });

  it('only resumes into an empty cart, and deletes a held order after a confirmation', async () => {
    localStorage.setItem(HELD_KEY, JSON.stringify({ version: 1, orders: [{
      id: 'h1', heldAt: '2026-12-14T10:00:00.000Z', heldBy: { id: 'u1', name: null }, member: null, discount: null, method: 'CASH', reference: '',
      lines: [{ productId: 'p1', name: 'مياه', quantity: '1' }],
    }] }));
    const view = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(view, 'إضافة منشفة إلى السلة')?.click(); });
    await act(async () => { buttonNamed(view, 'قائمة نقطة البيع')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('قائمة نقطة البيع') as HTMLElement, 'الطلبات المعلقة')?.click(); });
    const dialog = dialogNamed('الطلبات المعلقة') as HTMLElement;
    expect((buttonNamed(dialog, 'استئناف') as HTMLButtonElement).disabled).toBe(true);
    expect(dialog.textContent).toContain('أفرغ السلة أو علّقها قبل الاستئناف');
    await act(async () => { buttonNamed(dialog, 'حذف')?.click(); });
    expect(localStorage.getItem(HELD_KEY)).not.toBeNull();
    await act(async () => { buttonNamed(dialog, 'تأكيد الحذف')?.click(); });
    expect(localStorage.getItem(HELD_KEY)).toBeNull();
    expect(dialog.textContent).toContain('لا توجد طلبات معلقة');
  });

  it('reports held orders it cannot read instead of showing an empty list', async () => {
    localStorage.setItem(HELD_KEY, '{broken');
    const view = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(view, 'قائمة نقطة البيع')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('قائمة نقطة البيع') as HTMLElement, 'الطلبات المعلقة')?.click(); });
    expect(dialogNamed('الطلبات المعلقة')?.textContent).toContain('تعذّرت قراءة الطلبات المعلقة');
  });
});
