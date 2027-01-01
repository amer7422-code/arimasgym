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
type MockHeldOrder = {
  id: string; recoveryAvailable?: boolean; branchId: string; heldAt: string; heldBy: { id: string; name: string | null };
  lines: { productId: string; name: string; quantity: string }[];
  member: { id: string | null; memberNo: number | null; fullName: string | null; hidden: boolean } | null;
  discount: { type: 'AMOUNT' | 'PERCENT'; value: string } | null;
  method: 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'MOBILE_WALLET'; reference: string;
};
type MockHeldOrderInput = {
  id: string; branchId: string; lines: { productId: string; quantity: string }[];
  memberId?: string; discount?: { type: 'AMOUNT' | 'PERCENT'; value: string };
  method: 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'MOBILE_WALLET'; reference?: string;
};
let heldOrders: MockHeldOrder[] = [];
let heldOrderRecords = new Map<string, MockHeldOrder>();
let heldClaims = new Map<string, string>();
let consumedClaims = new Map<string, string>();
let heldConfirmFailure = false;
let heldLoadFailure = false;
// Number of hold requests whose response is lost after the server has saved the order.
let holdResponsesLost = 0;
let holdRefusal: Error | null = null;
const holdPosts = () => mocks.apiRequest.mock.calls.filter(([path, init]) => path === '/pos/held-orders' && init?.method === 'POST').map(([, init]) => init.body as MockHeldOrderInput);
const heldConfirms = () => mocks.apiRequest.mock.calls.filter(([path, init]) => /\/confirm$/.test(String(path)) && init?.method === 'POST');
const heldDeletes = () => mocks.apiRequest.mock.calls.filter(([path, init]) => String(path).startsWith('/pos/held-orders/') && init?.method === 'DELETE');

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
  heldOrders = [];
  heldOrderRecords = new Map();
  heldClaims = new Map();
  consumedClaims = new Map();
  heldConfirmFailure = false;
  heldLoadFailure = false;
  holdResponsesLost = 0;
  holdRefusal = null;
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(async (path: string, options?: { method?: string; body?: Partial<MockHeldOrderInput> & { claimToken?: string } }) => {
    if (path.startsWith('/catalog/products?')) return { items: [water, towel], total: 2, page: 1, pageSize: 50 };
    if (path.startsWith('/pos/held-orders?')) {
      if (heldLoadFailure) throw new Error('server unavailable');
      return { orders: heldOrders };
    }
    if (path === '/pos/held-orders' && options?.method === 'POST') {
      const body = options.body;
      if (!body?.id || !body.branchId || !body.lines || !body.method) throw new Error('missing held-order request body');
      if (holdRefusal) throw holdRefusal;
      // Like the server: the same id returns the order already saved, never a second one.
      const saved = heldOrderRecords.get(body.id);
      if (saved) {
        if (JSON.stringify(saved.lines.map((line) => [line.productId, line.quantity])) !== JSON.stringify(body.lines.map((line) => [line.productId, line.quantity]))) {
          throw new ApiError('This held-order id was already used for a different cart', 409);
        }
        return saved;
      }
      const order: MockHeldOrder = {
        id: body.id, branchId: body.branchId, heldAt: '2026-12-14T10:00:00.000Z',
        heldBy: { id: 'u1', name: 'كاشير أول' },
        lines: body.lines.map((line: { productId: string; quantity: string }) => ({ ...line, name: current[line.productId]?.name ?? 'Unknown' })),
        member: null, discount: body.discount ?? null, method: body.method, reference: body.reference ?? '',
      };
      heldOrders = [order, ...heldOrders];
      heldOrderRecords.set(order.id, order);
      if (holdResponsesLost > 0) { holdResponsesLost -= 1; throw new TypeError('Failed to fetch'); }
      return order;
    }
    const claimHeld = /^\/pos\/held-orders\/([^/?]+)\/claim$/.exec(path);
    if (claimHeld && options?.method === 'POST') {
      const id = decodeURIComponent(claimHeld[1] ?? '');
      const token = options.body?.claimToken;
      const order = heldOrderRecords.get(id) ?? heldOrders.find((item) => item.id === id);
      if (!order || !token) throw new ApiError('not found', 404);
      const owner = heldClaims.get(id);
      const consumed = consumedClaims.get(id);
      if (owner && owner !== token && !consumed) throw new ApiError('conflict', 409);
      heldClaims.set(id, token);
      heldOrderRecords.set(id, order);
      return { ...order, claimExpiresAt: '2026-12-14T10:02:00.000Z' };
    }
    const confirmHeld = /^\/pos\/held-orders\/([^/?]+)\/confirm$/.exec(path);
    if (confirmHeld && options?.method === 'POST') {
      const id = decodeURIComponent(confirmHeld[1] ?? '');
      const token = options.body?.claimToken;
      if (!token || (heldClaims.get(id) !== token && consumedClaims.get(id) !== token)) throw new ApiError('conflict', 409);
      consumedClaims.set(id, token);
      heldOrders = heldOrders.map((item) => item.id === id ? { ...item, recoveryAvailable: true } : item);
      if (heldConfirmFailure) { heldConfirmFailure = false; throw new Error('response lost after server commit'); }
      return { confirmed: true };
    }
    const removeHeld = /^\/pos\/held-orders\/([^/?]+)\?/.exec(path);
    if (removeHeld && options?.method === 'DELETE') {
      const id = decodeURIComponent(removeHeld[1] ?? '');
      const query = new URLSearchParams(path.slice(path.indexOf('?') + 1));
      // Like the server: an unexpired claim blocks deletion, except by the claim's own token.
      if (heldClaims.has(id) && !consumedClaims.has(id) && query.get('claimToken') !== heldClaims.get(id)) throw new ApiError('conflict', 409);
      if (consumedClaims.has(id) && query.get('claimToken') !== heldClaims.get(id)) throw new ApiError('conflict', 409);
      const before = heldOrders.length;
      heldOrders = heldOrders.filter((order) => order.id !== decodeURIComponent(removeHeld[1] ?? ''));
      if (heldOrders.length === before) throw new ApiError('not found', 404);
      return { deleted: true };
    }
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
  it('shares a held cart through the server and resumes it at current prices', async () => {
    const view = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(view, 'إضافة مياه إلى السلة')?.click(); });
    await act(async () => { buttonNamed(view, 'زيادة: مياه')?.click(); });
    await act(async () => { buttonNamed(view, 'تعليق الطلب')?.click(); });
    expect(heldOrders).toHaveLength(1);
    expect(heldOrders[0]).toMatchObject({ branchId: 'b1', heldBy: { id: 'u1', name: 'كاشير أول' }, lines: [{ productId: 'p1', name: 'مياه', quantity: '2' }], method: 'CASH' });
    expect(mocks.apiRequest.mock.calls.some(([path]) => String(path).startsWith('/pos/sales'))).toBe(false);
    expect(view.textContent).toContain('السلة فارغة');

    current.p1 = { ...water, price: '3000.00' };
    await act(async () => { buttonNamed(view, 'قائمة نقطة البيع')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('قائمة نقطة البيع') as HTMLElement, 'الطلبات المعلقة')?.click(); });
    const dialog = dialogNamed('الطلبات المعلقة') as HTMLElement;
    expect(dialog.textContent).toContain('مياه × 2');
    await act(async () => { buttonNamed(dialog, 'استئناف')?.click(); });
    await settle();
    expect(mocks.apiRequest.mock.calls.some(([path]) => path === '/catalog/products/p1')).toBe(true);
    expect(view.textContent).toContain('6,000.00 SDG');
    expect(heldOrders).toHaveLength(1);
    expect(mocks.apiRequest.mock.calls.some(([path]) => String(path).startsWith('/pos/sales'))).toBe(false);
  });

  it('resends the same hold after the response is lost, so the server keeps one order', async () => {
    holdResponsesLost = 1;
    const view = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(view, 'إضافة مياه إلى السلة')?.click(); });
    await act(async () => { buttonNamed(view, 'تعليق الطلب')?.click(); });
    // The server saved it, but the answer never arrived: the cart stays and the request is kept.
    expect(heldOrders).toHaveLength(1);
    expect(view.textContent).toContain('لم يصل رد الخادم');
    expect(view.textContent).not.toContain('السلة فارغة');
    const pending = JSON.parse(localStorage.getItem('arimas.pos.pending-hold:b1:u1') ?? 'null');
    expect(pending?.request.id).toBe(holdPosts()[0]?.id);

    await act(async () => { buttonNamed(view, 'تعليق الطلب')?.click(); });
    const posts = holdPosts();
    expect(posts).toHaveLength(2);
    expect(posts[1]).toEqual(posts[0]);
    expect(heldOrders).toHaveLength(1);
    expect(localStorage.getItem('arimas.pos.pending-hold:b1:u1')).toBeNull();
    expect(view.textContent).toContain('السلة فارغة');
  });

  it('survives a reload: the pending hold is sent again with its stored id', async () => {
    holdResponsesLost = 1;
    const first = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(first, 'إضافة مياه إلى السلة')?.click(); });
    await act(async () => { buttonNamed(first, 'تعليق الطلب')?.click(); });
    const firstId = holdPosts()[0]?.id;
    if (root) act(() => root?.unmount());
    container?.remove();
    root = undefined;
    container = undefined;

    // After the reload the cashier builds another cart; the earlier hold is settled first, with its own id.
    const second = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(second, 'إضافة منشفة إلى السلة')?.click(); });
    await act(async () => { buttonNamed(second, 'تعليق الطلب')?.click(); });
    const posts = holdPosts();
    expect(posts).toHaveLength(3);
    expect(posts[1]?.id).toBe(firstId);
    expect(posts[2]?.id).not.toBe(firstId);
    expect(heldOrders.map((order) => order.lines[0]?.productId).sort()).toEqual(['p1', 'p2']);
    expect(localStorage.getItem('arimas.pos.pending-hold:b1:u1')).toBeNull();
  });

  it('drops the pending hold when the server refuses it, since nothing was saved', async () => {
    holdRefusal = new ApiError('This branch has reached its held-order limit', 409);
    const view = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(view, 'إضافة مياه إلى السلة')?.click(); });
    await act(async () => { buttonNamed(view, 'تعليق الطلب')?.click(); });
    expect(view.textContent).toContain('وصل الفرع إلى الحد الأقصى');
    expect(localStorage.getItem('arimas.pos.pending-hold:b1:u1')).toBeNull();
    expect(heldOrders).toHaveLength(0);
  });

  it('shows that a member is attached without their details when the server hides them', async () => {
    heldOrders = [{ id: 'h-member', branchId: 'b1', heldAt: '2026-12-14T10:00:00.000Z', heldBy: { id: 'u2', name: null }, member: { id: null, memberNo: null, fullName: null, hidden: true }, discount: null, method: 'CASH', reference: '', lines: [{ productId: 'p1', name: 'مياه', quantity: '1' }] }];
    const view = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(view, 'قائمة نقطة البيع')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('قائمة نقطة البيع') as HTMLElement, 'الطلبات المعلقة')?.click(); });
    const dialog = dialogNamed('الطلبات المعلقة') as HTMLElement;
    expect(dialog.textContent).toContain('البيانات مخفية');
    await act(async () => { buttonNamed(dialog, 'استئناف')?.click(); });
    await settle();
    expect(view.querySelector('section[aria-label="العميل"]')?.textContent ?? view.textContent).toContain('البيانات مخفية');
  });

  it('recovers a cart after the confirm response is lost and the page reloads', async () => {
    heldOrders = [{ id: 'recover-1', branchId: 'b1', heldAt: '2026-12-14T10:00:00.000Z', heldBy: { id: 'u1', name: null }, member: null, discount: null, method: 'CASH', reference: '', lines: [{ productId: 'p1', name: 'مياه', quantity: '1' }] }];
    heldConfirmFailure = true;
    const firstView = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(firstView, 'قائمة نقطة البيع')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('قائمة نقطة البيع') as HTMLElement, 'الطلبات المعلقة')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('الطلبات المعلقة') as HTMLElement, 'استئناف')?.click(); });
    await settle();
    expect(firstView.textContent).toContain('لا تُتم البيع الآن');
    expect((buttonNamed(firstView, 'إتمام البيع') as HTMLButtonElement).disabled).toBe(true);
    // The server committed consumption but the response was lost; the client must recover by retrying the same token.
    expect(heldOrders).toHaveLength(1);

    if (root) act(() => root?.unmount());
    container?.remove();
    root = undefined;
    container = undefined;
    const recoveredView = await render(<PosPage isArabic />);
    await settle();
    expect(recoveredView.textContent).toContain('2,500.00 SDG');
    expect(heldOrders).toHaveLength(1);
    expect(localStorage.getItem('arimas.pos.held-order-recovery:b1:u1')).not.toBeNull();
    await act(async () => { buttonNamed(recoveredView, 'تفريغ السلة')?.click(); });
    expect(localStorage.getItem('arimas.pos.held-order-recovery:b1:u1')).toBeNull();
  });

  it.each([
    ['network failure', new Error('network unavailable')],
    ['server error', Object.assign(new Error('server error'), { status: 500 })],
  ])('keeps the shared held order when product verification has a temporary %s', async (_label, failure) => {
    heldOrders = [{ id: 'h1', branchId: 'b1', heldAt: '2026-12-14T10:00:00.000Z', heldBy: { id: 'u1', name: null }, member: null, discount: null, method: 'CASH', reference: '', lines: [{ productId: 'p1', name: 'مياه', quantity: '1' }] }];
    productFailure = failure;
    const view = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(view, 'قائمة نقطة البيع')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('قائمة نقطة البيع') as HTMLElement, 'الطلبات المعلقة')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('الطلبات المعلقة') as HTMLElement, 'استئناف')?.click(); });
    await settle();
    expect(heldOrders).toHaveLength(1);
    expect(heldOrders[0]?.id).toBe('h1');
    expect(view.textContent).toContain('تعذّر التحقق من المنتجات الآن');
    expect(view.querySelector('aside')?.textContent).toContain('السلة فارغة');
  });

  it('leaves out products that can no longer be sold, and names them', async () => {
    heldOrders = [{ id: 'h1', branchId: 'b1', heldAt: '2026-12-14T10:00:00.000Z', heldBy: { id: 'u1', name: null }, member: null, discount: null, method: 'CASH', reference: '', lines: [{ productId: 'p1', name: 'مياه', quantity: '1' }, { productId: 'p2', name: 'منشفة', quantity: '1' }] }];
    current.p2 = null;
    const view = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(view, 'قائمة نقطة البيع')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('قائمة نقطة البيع') as HTMLElement, 'الطلبات المعلقة')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('الطلبات المعلقة') as HTMLElement, 'استئناف')?.click(); });
    await settle();
    expect(view.textContent).toContain('لم يعد متاحًا للبيع: منشفة');
    expect(view.querySelector('aside')?.textContent).toContain('مياه');
    // The cart still contains a sellable line, so the confirmed tombstone remains available to other devices.
    expect(heldOrders).toHaveLength(1);
  });

  it('keeps a held order whose only product is now out of stock, instead of discarding it', async () => {
    heldOrders = [{ id: 'h1', branchId: 'b1', heldAt: '2026-12-14T10:00:00.000Z', heldBy: { id: 'u1', name: null }, member: null, discount: null, method: 'CASH', reference: '', lines: [{ productId: 'p1', name: 'مياه', quantity: '1' }] }];
    current.p1 = { ...water, stock: { ...water.stock, quantity: '0', status: 'OUT' } };
    const view = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(view, 'قائمة نقطة البيع')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('قائمة نقطة البيع') as HTMLElement, 'الطلبات المعلقة')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('الطلبات المعلقة') as HTMLElement, 'استئناف')?.click(); });
    await settle();
    expect(view.textContent).toContain('كل منتجاته غير متاحة للبيع الآن: مياه');
    expect(view.querySelector('aside')?.textContent).toContain('السلة فارغة');
    expect(heldOrders).toHaveLength(1);
    expect(heldConfirms()).toHaveLength(0);
    expect(heldDeletes()).toHaveLength(0);
  });

  it('keeps a held order when every one of its products is unavailable, until a cashier deletes it', async () => {
    heldOrders = [{ id: 'h-all', branchId: 'b1', heldAt: '2026-12-14T10:00:00.000Z', heldBy: { id: 'u1', name: null }, member: null, discount: null, method: 'CASH', reference: '', lines: [{ productId: 'p1', name: 'مياه', quantity: '1' }, { productId: 'p2', name: 'منشفة', quantity: '1' }] }];
    current.p1 = null;
    current.p2 = null;
    const view = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(view, 'قائمة نقطة البيع')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('قائمة نقطة البيع') as HTMLElement, 'الطلبات المعلقة')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('الطلبات المعلقة') as HTMLElement, 'استئناف')?.click(); });
    await settle();
    expect(view.textContent).toContain('كل منتجاته غير متاحة للبيع الآن');
    expect(heldOrders.map((order) => order.id)).toEqual(['h-all']);
    expect(heldConfirms()).toHaveLength(0);
    expect(heldDeletes()).toHaveLength(0);

    // The cashier can delete it at once: the browser sends the claim it still holds, so the lease does not block it.
    const dialog = dialogNamed('الطلبات المعلقة') as HTMLElement;
    await act(async () => { buttonNamed(dialog, 'حذف')?.click(); });
    await act(async () => { buttonNamed(dialog, 'تأكيد الحذف')?.click(); });
    await settle();
    expect(heldDeletes()).toHaveLength(1);
    expect(String(heldDeletes()[0]?.[0])).toContain('claimToken=');
    expect(heldOrders).toHaveLength(0);
  });

  describe('after the page reloads during the claim lease of an order it could not resume', () => {
    const claimTokens = () => mocks.apiRequest.mock.calls
      .filter(([path, init]) => /\/claim$/.test(String(path)) && init?.method === 'POST')
      .map(([, init]) => (init as { body?: { claimToken?: string } } | undefined)?.body?.claimToken);

    async function resumeAllUnavailableThenReload() {
      heldOrders = [{ id: 'h-all', branchId: 'b1', heldAt: '2026-12-14T10:00:00.000Z', heldBy: { id: 'u1', name: null }, member: null, discount: null, method: 'CASH', reference: '', lines: [{ productId: 'p1', name: 'مياه', quantity: '1' }] }];
      current.p1 = null;
      const first = await render(<PosPage isArabic />);
      await act(async () => { buttonNamed(first, 'قائمة نقطة البيع')?.click(); });
      await act(async () => { buttonNamed(dialogNamed('قائمة نقطة البيع') as HTMLElement, 'الطلبات المعلقة')?.click(); });
      await act(async () => { buttonNamed(dialogNamed('الطلبات المعلقة') as HTMLElement, 'استئناف')?.click(); });
      await settle();
      expect(first.textContent).toContain('كل منتجاته غير متاحة للبيع الآن');
      expect(localStorage.getItem('arimas.pos.held-order-recovery:b1:u1')).toBeNull();
      expect(localStorage.getItem('arimas.pos.unresumed-claims:b1:u1')).toContain('h-all');
      if (root) act(() => root?.unmount());
      container?.remove();
      root = undefined;
      container = undefined;
      const view = await render(<PosPage isArabic />);
      await act(async () => { buttonNamed(view, 'قائمة نقطة البيع')?.click(); });
      await act(async () => { buttonNamed(dialogNamed('قائمة نقطة البيع') as HTMLElement, 'الطلبات المعلقة')?.click(); });
      return view;
    }

    it('lets the same cashier delete it at once with the stored claim', async () => {
      await resumeAllUnavailableThenReload();
      const dialog = dialogNamed('الطلبات المعلقة') as HTMLElement;
      await act(async () => { buttonNamed(dialog, 'حذف')?.click(); });
      await act(async () => { buttonNamed(dialog, 'تأكيد الحذف')?.click(); });
      await settle();
      expect(heldDeletes()).toHaveLength(1);
      expect(String(heldDeletes()[0]?.[0])).toContain(`claimToken=${claimTokens()[0]}`);
      expect(heldOrders).toHaveLength(0);
      expect(localStorage.getItem('arimas.pos.unresumed-claims:b1:u1')).toBeNull();
    });

    it('lets the same cashier resume it at once once its product is back', async () => {
      const view = await resumeAllUnavailableThenReload();
      current.p1 = water;
      await act(async () => { buttonNamed(dialogNamed('الطلبات المعلقة') as HTMLElement, 'استئناف')?.click(); });
      await settle();
      const tokens = claimTokens();
      expect(tokens).toHaveLength(2);
      expect(tokens[1]).toBe(tokens[0]);
      expect(heldConfirms()).toHaveLength(1);
      expect(view.querySelector('aside')?.textContent).toContain('مياه');
      expect(localStorage.getItem('arimas.pos.unresumed-claims:b1:u1')).toBeNull();
    });

    describe('when storage refuses the unresumed claim token', () => {
      let failingStorage: { mockRestore: () => void } | undefined;
      beforeEach(() => {
        const setItem = Storage.prototype.setItem;
        failingStorage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
          if (key.startsWith('arimas.pos.unresumed-claims:')) throw new DOMException('quota', 'QuotaExceededError');
          setItem.call(this, key, value);
        });
      });
      afterEach(() => { failingStorage?.mockRestore(); });

      async function resumeAllUnavailable() {
        heldOrders = [{ id: 'h-all', branchId: 'b1', heldAt: '2026-12-14T10:00:00.000Z', heldBy: { id: 'u1', name: null }, member: null, discount: null, method: 'CASH', reference: '', lines: [{ productId: 'p1', name: 'مياه', quantity: '1' }] }];
        current.p1 = null;
        const view = await render(<PosPage isArabic />);
        await act(async () => { buttonNamed(view, 'قائمة نقطة البيع')?.click(); });
        await act(async () => { buttonNamed(dialogNamed('قائمة نقطة البيع') as HTMLElement, 'الطلبات المعلقة')?.click(); });
        await act(async () => { buttonNamed(dialogNamed('الطلبات المعلقة') as HTMLElement, 'استئناف')?.click(); });
        await settle();
        expect(view.textContent).toContain('كل منتجاته غير متاحة للبيع الآن');
        return view;
      }

      it('keeps the recovery record, and a reload resumes the order with the same claim', async () => {
        await resumeAllUnavailable();
        expect(localStorage.getItem('arimas.pos.unresumed-claims:b1:u1')).toBeNull();
        expect(localStorage.getItem('arimas.pos.held-order-recovery:b1:u1')).toContain('h-all');
        expect(heldDeletes()).toHaveLength(0);
        expect(heldOrders.map((order) => order.id)).toEqual(['h-all']);

        if (root) act(() => root?.unmount());
        container?.remove();
        root = undefined;
        container = undefined;
        current.p1 = water;
        const view = await render(<PosPage isArabic />);
        await settle();
        const tokens = claimTokens();
        expect(tokens).toHaveLength(2);
        expect(tokens[1]).toBe(tokens[0]);
        expect(heldConfirms()).toHaveLength(1);
        expect(view.querySelector('aside')?.textContent).toContain('مياه');
      });

      it('still lets the cashier delete it at once, and then drops the recovery record', async () => {
        await resumeAllUnavailable();
        const dialog = dialogNamed('الطلبات المعلقة') as HTMLElement;
        await act(async () => { buttonNamed(dialog, 'حذف')?.click(); });
        await act(async () => { buttonNamed(dialog, 'تأكيد الحذف')?.click(); });
        await settle();
        expect(heldDeletes()).toHaveLength(1);
        expect(String(heldDeletes()[0]?.[0])).toContain(`claimToken=${claimTokens()[0]}`);
        expect(heldOrders).toHaveLength(0);
        expect(localStorage.getItem('arimas.pos.held-order-recovery:b1:u1')).toBeNull();
      });
    });
  });

  it('only resumes into an empty cart, and deletes a held order after confirmation', async () => {
    heldOrders = [{ id: 'h1', branchId: 'b1', heldAt: '2026-12-14T10:00:00.000Z', heldBy: { id: 'u1', name: null }, member: null, discount: null, method: 'CASH', reference: '', lines: [{ productId: 'p1', name: 'مياه', quantity: '1' }] }];
    const view = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(view, 'إضافة منشفة إلى السلة')?.click(); });
    await act(async () => { buttonNamed(view, 'قائمة نقطة البيع')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('قائمة نقطة البيع') as HTMLElement, 'الطلبات المعلقة')?.click(); });
    const dialog = dialogNamed('الطلبات المعلقة') as HTMLElement;
    expect((buttonNamed(dialog, 'استئناف') as HTMLButtonElement).disabled).toBe(true);
    expect(dialog.textContent).toContain('أفرغ السلة أو علّقها قبل الاستئناف');
    await act(async () => { buttonNamed(dialog, 'حذف')?.click(); });
    expect(heldOrders).toHaveLength(1);
    await act(async () => { buttonNamed(dialog, 'تأكيد الحذف')?.click(); });
    await settle();
    expect(heldOrders).toHaveLength(0);
    expect(dialog.textContent).toContain('لا توجد طلبات معلقة');
  });

  it('reports server load failures instead of showing an empty list', async () => {
    heldLoadFailure = true;
    const view = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(view, 'قائمة نقطة البيع')?.click(); });
    await act(async () => { buttonNamed(dialogNamed('قائمة نقطة البيع') as HTMLElement, 'الطلبات المعلقة')?.click(); });
    expect(dialogNamed('الطلبات المعلقة')?.textContent).toContain('تعذّر تحميل الطلبات المعلقة من الخادم');
    expect(dialogNamed('الطلبات المعلقة')?.textContent).not.toContain('لا توجد طلبات معلقة');
  });
});
