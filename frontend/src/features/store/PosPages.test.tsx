// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  permissions: new Set<string>(),
  auth: {
    hasPermission: (permission: string) => mocks.permissions.has(permission),
    user: { id: 'u1' },
    branches: [{ id: 'b1', code: 'KRT', name: 'الخرطوم', currency: 'SDG', timezone: 'Africa/Khartoum' }],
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

import OrdersPage from './OrdersPage';
import PosPage from './PosPage';
import { discountCentsFor, formatCents, lineCents } from './posApi';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const piece = { id: 'u1', code: 'piece', nameAr: 'قطعة', nameEn: 'Piece', isSystem: true, isActive: true };
const water = {
  id: 'p1', branchId: 'b1', name: 'مياه', code: null, price: '2500.00', currency: 'SDG', category: null,
  baseUnit: piece, showInPos: true, showInStore: false, status: 'ACTIVE', primaryImageId: null, imageCount: 0,
  barcodes: [{ id: 'bc1', value: '4006381333931', symbology: 'EAN13' }], stock: { quantity: '5', lowStockThreshold: null, status: 'IN_STOCK' },
  updatedAt: '2026-12-14T00:00:00.000Z',
};
const hidden = { ...water, id: 'p2', name: 'مخفي', showInPos: false, barcodes: [] };
const sold = {
  id: 's1', branchId: 'b1', status: 'COMPLETED', invoiceNo: 'INV-KRT-000001', receiptNo: 'KRT-000001', method: 'CASH',
  member: null, cashier: { id: 'u1', name: 'الكاشير' }, itemCount: 1, total: '5000.00', currency: 'SDG', createdAt: '2026-12-14T09:00:00.000Z',
  invoiceId: 'i1', reference: null, subtotal: '5000.00', discount: null, discountTotal: '0.00',
  lines: [{ productId: 'p1', name: 'مياه', quantity: '2', unitPrice: '2500.00', discount: '0.00', total: '5000.00' }], cancellation: null,
};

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

const buttonNamed = (view: ParentNode, label: string) =>
  Array.from(view.querySelectorAll('button')).find((button) => button.getAttribute('aria-label') === label || button.textContent?.trim() === label);

function setValue(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')?.set;
  setter?.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}

beforeEach(() => {
  localStorage.removeItem('arimas.pos.pending-sale:b1:u1');
  mocks.permissions.clear();
  mocks.apiRequest.mockReset();
  mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string }) => {
    if (path.startsWith('/catalog/products?')) return { items: [water, hidden], total: 2, page: 1, pageSize: 50 };
    if (path.startsWith('/catalog/categories?')) return [];
    if (path === '/pos/sales' && init?.method === 'POST') return sold;
    if (path.startsWith('/pos/sales?')) return { items: [sold], total: 1, page: 1, pageSize: 25 };
    if (path === '/pos/sales/s1') return sold;
    if (path === '/pos/sales/s1/cancel') return { ...sold, status: 'CANCELLED', cancellation: { at: '2026-12-14T10:00:00.000Z', by: { id: 'u2', name: 'المدير' }, reason: 'خطأ', creditNoteNo: 'CN-KRT-000001', refundReceiptNo: 'KRT-000002' } };
    throw new Error(`unexpected ${path}`);
  });
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
});

describe('point-of-sale price preview', () => {
  it('matches the server rules to the cent', () => {
    expect(formatCents(lineCents('3', '2500.00') ?? -1n)).toBe('7500.00');
    expect(formatCents(lineCents('0.5', '1999.99') ?? -1n)).toBe('1000.00');
    expect(formatCents(discountCentsFor(1005n, { type: 'PERCENT', value: '50' }) ?? -1n)).toBe('5.03');
    expect(discountCentsFor(5000n, { type: 'AMOUNT', value: '50' })).toBeNull();
    expect(discountCentsFor(5000n, { type: 'PERCENT', value: '100' })).toBeNull();
    expect(lineCents('abc', '1.00')).toBeNull();
  });
});

describe('point-of-sale page', () => {
  it('sells the cart with an Idempotency-Key and shows the invoice and receipt', async () => {
    ['pos.sell', 'product.read'].forEach((permission) => mocks.permissions.add(permission));
    const view = await render(<PosPage isArabic />);
    expect(view.querySelector('h1')?.textContent).toBe('نقطة البيع');
    expect(buttonNamed(view, 'إضافة مخفي إلى السلة')).toBeUndefined();
    expect(view.textContent).not.toContain('خصم على الفاتورة');
    await act(async () => { buttonNamed(view, 'إضافة مياه إلى السلة')?.click(); });
    await act(async () => { buttonNamed(view, 'زيادة: مياه')?.click(); });
    expect(view.textContent).toContain('5,000.00 SDG');
    expect(view.textContent).toContain('زبون عابر');
    await act(async () => { buttonNamed(view, 'إتمام البيع')?.click(); });
    const call = mocks.apiRequest.mock.calls.find(([path, init]) => path === '/pos/sales' && init?.method === 'POST');
    expect(call?.[1]).toMatchObject({ body: { branchId: 'b1', items: [{ productId: 'p1', quantity: '2' }], method: 'CASH' } });
    expect(call?.[1].headers['Idempotency-Key']).toMatch(/^pos-/);
    expect(view.textContent).toContain('INV-KRT-000001');
    expect(view.textContent).toContain('السلة فارغة');
  });

  it('preserves the exact sale intent and idempotency key after a lost response, including across reload', async () => {
    ['pos.sell', 'product.read'].forEach((permission) => mocks.permissions.add(permission));
    let attempts = 0;
    mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string }) => {
      if (path.startsWith('/catalog/products?')) return { items: [water], total: 1, page: 1, pageSize: 50 };
      if (path.startsWith('/catalog/categories?')) return [];
      if (path === '/pos/sales' && init?.method === 'POST') {
        attempts += 1;
        if (attempts === 1) throw new Error('network response lost');
        return sold;
      }
      throw new Error(`unexpected ${path}`);
    });

    const view = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(view, 'إضافة مياه إلى السلة')?.click(); });
    await act(async () => { buttonNamed(view, 'إتمام البيع')?.click(); });

    const firstCall = mocks.apiRequest.mock.calls.find(([path, init]) => path === '/pos/sales' && init?.method === 'POST');
    const firstKey = firstCall?.[1].headers['Idempotency-Key'];
    expect(firstKey).toMatch(/^pos-/);
    expect(view.textContent).toContain('هناك محاولة بيع سابقة لم تُحسم نتيجتها');
    expect((buttonNamed(view, 'إضافة مياه إلى السلة') as HTMLButtonElement).disabled).toBe(true);
    expect((buttonNamed(view, 'إعادة محاولة البيع السابق') as HTMLButtonElement).disabled).toBe(false);
    expect(buttonNamed(view, 'تخلّص من المحاولة المعلّقة')).toBeUndefined();

    act(() => { root?.unmount(); });
    container?.remove();
    root = undefined;
    container = undefined;

    const reloaded = await render(<PosPage isArabic />);
    expect(reloaded.textContent).toContain('هناك محاولة بيع سابقة لم تُحسم نتيجتها');
    await act(async () => { buttonNamed(reloaded, 'إعادة محاولة البيع السابق')?.click(); });

    const saleCalls = mocks.apiRequest.mock.calls.filter(([path, init]) => path === '/pos/sales' && init?.method === 'POST');
    expect(saleCalls).toHaveLength(2);
    expect(saleCalls[1]?.[1].headers['Idempotency-Key']).toBe(firstKey);
    expect(saleCalls[1]?.[1].body).toEqual(saleCalls[0]?.[1].body);
    expect(reloaded.textContent).toContain('INV-KRT-000001');
    expect(reloaded.textContent).toContain('السلة فارغة');
    expect(localStorage.getItem('arimas.pos.pending-sale:b1:u1')).toBeNull();
  });

  it('blocks sales when the pending-sale recovery record is corrupt', async () => {
    ['pos.sell', 'product.read'].forEach((permission) => mocks.permissions.add(permission));
    localStorage.setItem('arimas.pos.pending-sale:b1:u1', '{not-valid-json');
    const view = await render(<PosPage isArabic />);
    expect(view.textContent).toContain('تعذّرت قراءة سجل محاولة بيع سابقة');
    expect(view.textContent).toContain('المتصفح يمنع الوصول إلى التخزين المحلي');
    expect((buttonNamed(view, 'إضافة مياه إلى السلة') as HTMLButtonElement).disabled).toBe(true);
    expect((buttonNamed(view, 'إتمام البيع') as HTMLButtonElement).disabled).toBe(true);
    expect(mocks.apiRequest.mock.calls.some(([path, init]) => path === '/pos/sales' && init?.method === 'POST')).toBe(false);
  });

  const pendingBody = { branchId: 'b1', items: [{ productId: 'p1', quantity: '1' }], method: 'CASH' };
  const v2Fingerprint = (key: string) => JSON.stringify(['pos-pending-sale-v2', 'b1', 'u1', key, pendingBody]);
  function storePendingSale(key: string, fingerprint = v2Fingerprint(key)) {
    localStorage.setItem('arimas.pos.pending-sale:b1:u1', JSON.stringify({ branchId: 'b1', cashierId: 'u1', fingerprint, key, body: pendingBody }));
  }

  it.each([
    ['its key changed alone', () => storePendingSale('pos-attempt-other-1', v2Fingerprint('pos-attempt-original-1'))],
    ['its key is not a valid attempt key', () => storePendingSale('bad key!')],
    ['it uses the earlier, request-only fingerprint', () => storePendingSale('pos-attempt-legacy-1', JSON.stringify(pendingBody))],
  ])('treats a pending record as unreadable when %s: no retry, no settling, no new sale', async (_case, store) => {
    ['pos.sell', 'product.read'].forEach((permission) => mocks.permissions.add(permission));
    store();
    const view = await render(<PosPage isArabic />);
    expect(view.textContent).toContain('تعذّرت قراءة سجل محاولة بيع سابقة');
    expect(buttonNamed(view, 'التحقق من نتيجة البيع')).toBeUndefined();
    expect(buttonNamed(view, 'إعادة محاولة البيع السابق')).toBeUndefined();
    expect((buttonNamed(view, 'إضافة مياه إلى السلة') as HTMLButtonElement).disabled).toBe(true);
    expect((buttonNamed(view, 'إتمام البيع') as HTMLButtonElement).disabled).toBe(true);
    expect(mocks.apiRequest.mock.calls.some(([path]) => String(path).startsWith('/pos/sales'))).toBe(false);
  });

  it('shows that a settled attempt\'s sale was later cancelled, not a completed sale', async () => {
    ['pos.sell', 'product.read'].forEach((permission) => mocks.permissions.add(permission));
    storePendingSale('pos-attempt-cancelled-1');
    const fallback = mocks.apiRequest.getMockImplementation();
    mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string }) =>
      (path === '/pos/sales/attempts/pos-attempt-cancelled-1/resolve' ? { outcome: 'SOLD', sale: { ...sold, status: 'CANCELLED' } } : fallback?.(path, init)));
    const view = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(view, 'التحقق من نتيجة البيع')?.click(); });
    expect(view.textContent).toContain('نُفّذت هذه المحاولة كبيع، لكنه أُلغي لاحقًا من الطلبات.');
    expect(view.textContent).toContain('INV-KRT-000001');
    expect(view.textContent).not.toContain('تم البيع');
    expect(localStorage.getItem('arimas.pos.pending-sale:b1:u1')).toBeNull();
  });

  it('settles a pending attempt on the server and shows the sale it made (SOLD)', async () => {
    ['pos.sell', 'product.read'].forEach((permission) => mocks.permissions.add(permission));
    storePendingSale('pos-attempt-sold-1');
    const fallback = mocks.apiRequest.getMockImplementation();
    mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string }) =>
      (path === '/pos/sales/attempts/pos-attempt-sold-1/resolve' ? { outcome: 'SOLD', sale: sold } : fallback?.(path, init)));
    const view = await render(<PosPage isArabic />);
    expect(view.textContent).toContain('pos-attempt-sold-1');
    await act(async () => { buttonNamed(view, 'التحقق من نتيجة البيع')?.click(); });
    const call = mocks.apiRequest.mock.calls.find(([path]) => path === '/pos/sales/attempts/pos-attempt-sold-1/resolve');
    expect(call?.[1]).toMatchObject({ method: 'POST', body: { branchId: 'b1' } });
    // It never sends the sale again: the server answered with the sale the attempt made.
    expect(mocks.apiRequest.mock.calls.some(([path, init]) => path === '/pos/sales' && init?.method === 'POST')).toBe(false);
    expect(view.textContent).toContain('INV-KRT-000001');
    expect(view.textContent).not.toContain('هناك محاولة بيع سابقة لم تُحسم نتيجتها');
    expect(localStorage.getItem('arimas.pos.pending-sale:b1:u1')).toBeNull();
  });

  it('clears a pending attempt only when the server settles it as NOT_SOLD, and keeps it when settling fails', async () => {
    ['pos.sell', 'product.read'].forEach((permission) => mocks.permissions.add(permission));
    storePendingSale('pos-attempt-unsold-1');
    let settles = 0;
    const fallback = mocks.apiRequest.getMockImplementation();
    mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string }) => {
      if (path === '/pos/sales/attempts/pos-attempt-unsold-1/resolve') {
        settles += 1;
        if (settles === 1) throw new Error('network down');
        return { outcome: 'NOT_SOLD', sale: null };
      }
      return fallback?.(path, init);
    });
    const view = await render(<PosPage isArabic />);
    await act(async () => { buttonNamed(view, 'التحقق من نتيجة البيع')?.click(); });
    // No answer from the server: the attempt stays, and selling stays blocked.
    expect(localStorage.getItem('arimas.pos.pending-sale:b1:u1')).not.toBeNull();
    expect((buttonNamed(view, 'إضافة مياه إلى السلة') as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { buttonNamed(view, 'التحقق من نتيجة البيع')?.click(); });
    expect(localStorage.getItem('arimas.pos.pending-sale:b1:u1')).toBeNull();
    expect(view.textContent).toContain('تأكد الخادم أن المحاولة السابقة لم تُنفَّذ');
    expect((buttonNamed(view, 'إضافة مياه إلى السلة') as HTMLButtonElement).disabled).toBe(false);
    expect(mocks.apiRequest.mock.calls.some(([path, init]) => path === '/pos/sales' && init?.method === 'POST')).toBe(false);
  });

  it('shows categories as horizontal buttons that filter the products at once', async () => {
    ['pos.sell', 'product.read'].forEach((permission) => mocks.permissions.add(permission));
    const drinks = { id: 'c1', branchId: 'b1', parentId: null, name: 'مشروبات', description: null, sortOrder: 0, status: 'ACTIVE', productCount: 1 };
    const juice = { ...water, id: 'p3', name: 'عصير', category: { id: 'c1', name: 'مشروبات' } };
    const fallback = mocks.apiRequest.getMockImplementation();
    mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string }) => {
      if (path.startsWith('/catalog/categories?')) return [drinks];
      if (path.startsWith('/catalog/products?') && path.includes('categoryId=c1')) return { items: [juice], total: 1, page: 1, pageSize: 50 };
      return fallback?.(path, init);
    });
    const view = await render(<PosPage isArabic />);
    const group = view.querySelector('[role="group"][aria-label="الفئات"]') as HTMLElement;
    expect(Array.from(group.querySelectorAll('button')).map((button) => button.textContent)).toEqual(['الكل', 'مشروبات']);
    expect(buttonNamed(group, 'الكل')?.getAttribute('aria-pressed')).toBe('true');
    expect(view.querySelector('select')).toBeNull();
    expect(buttonNamed(view, 'إضافة مياه إلى السلة')).toBeDefined();
    expect(buttonNamed(view, 'إضافة عصير إلى السلة')).toBeUndefined();
    await act(async () => { buttonNamed(group, 'مشروبات')?.click(); });
    await act(async () => { await Promise.resolve(); });
    expect(mocks.apiRequest.mock.calls.some(([path]) => String(path).startsWith('/catalog/products?') && String(path).includes('categoryId=c1'))).toBe(true);
    expect(buttonNamed(group, 'مشروبات')?.getAttribute('aria-pressed')).toBe('true');
    // The grid now shows only the chosen category's products.
    expect(buttonNamed(view, 'إضافة عصير إلى السلة')).toBeDefined();
    expect(buttonNamed(view, 'إضافة مياه إلى السلة')).toBeUndefined();
    await act(async () => { buttonNamed(group, 'الكل')?.click(); });
    await act(async () => { await Promise.resolve(); });
    expect(buttonNamed(view, 'إضافة مياه إلى السلة')).toBeDefined();
    expect(buttonNamed(view, 'إضافة عصير إلى السلة')).toBeUndefined();
  });

  it('finds a scanned barcode on the server when its product is not on screen, and loads more products on demand', async () => {
    ['pos.sell', 'product.read'].forEach((permission) => mocks.permissions.add(permission));
    const juice = { ...water, id: 'p3', name: 'عصير', barcodes: [{ id: 'bc3', value: '5000112637922', symbology: 'EAN13' }] };
    mocks.apiRequest.mockImplementation(async (path: string) => {
      if (path.startsWith('/catalog/categories?')) return [];
      if (path.includes('search=5000112637922')) return { items: [juice], total: 1, page: 1, pageSize: 50 };
      if (path.includes('page=2')) return { items: [juice], total: 51, page: 2, pageSize: 50 };
      if (path.startsWith('/catalog/products?')) return { items: [water], total: 51, page: 1, pageSize: 50 };
      throw new Error(`unexpected ${path}`);
    });
    const view = await render(<PosPage isArabic />);
    const search = view.querySelector('input[type="search"]') as HTMLInputElement;
    await act(async () => { setValue(search, '5000112637922'); });
    await act(async () => { search.form?.requestSubmit(); });
    await act(async () => { await Promise.resolve(); });
    expect(view.querySelector('aside')?.textContent).toContain('عصير');
    expect(search.value).toBe('');
    await act(async () => { buttonNamed(view, 'عرض المزيد من المنتجات')?.click(); });
    await act(async () => { await Promise.resolve(); });
    expect(buttonNamed(view, 'إضافة عصير إلى السلة')).toBeDefined();
    expect(buttonNamed(view, 'عرض المزيد من المنتجات')).toBeUndefined();
  });

  it('adds a scanned barcode straight to the cart and offers the discount with pos.discount', async () => {
    ['pos.sell', 'pos.discount', 'product.read'].forEach((permission) => mocks.permissions.add(permission));
    const view = await render(<PosPage isArabic />);
    const search = view.querySelector('input[type="search"]') as HTMLInputElement;
    await act(async () => { setValue(search, '4006381333931'); });
    await act(async () => { search.form?.requestSubmit(); });
    expect(view.querySelector('aside')?.textContent).toContain('مياه');
    expect(view.textContent).toContain('خصم على الفاتورة');
  });
});

describe('orders page', () => {
  it('lists walk-in sales and hides cancellation without pos.cancel', async () => {
    mocks.permissions.add('order.read');
    const view = await render(<OrdersPage isArabic />);
    expect(view.querySelector('h1')?.textContent).toBe('إدارة الطلبات');
    expect(view.textContent).toContain('INV-KRT-000001');
    expect(view.textContent).toContain('زبون عابر');
    await act(async () => { buttonNamed(view, 'عرض: INV-KRT-000001')?.click(); });
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog.textContent).toContain('مياه');
    expect(buttonNamed(dialog, 'إلغاء البيع')).toBeUndefined();
  });

  it('cancels a cash sale only after the refund is confirmed, with an Idempotency-Key', async () => {
    ['order.read', 'pos.cancel'].forEach((permission) => mocks.permissions.add(permission));
    const view = await render(<OrdersPage isArabic />);
    await act(async () => { buttonNamed(view, 'عرض: INV-KRT-000001')?.click(); });
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    await act(async () => { buttonNamed(dialog, 'إلغاء البيع')?.click(); });
    await act(async () => { setValue(dialog.querySelector('textarea') as HTMLTextAreaElement, 'خطأ'); });
    const confirm = buttonNamed(dialog, 'تأكيد الإلغاء') as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    // A cash refund has no reference to enter.
    expect(dialog.textContent).not.toContain('مرجع الاسترداد');
    await act(async () => { dialog.querySelector('form')?.requestSubmit(); });
    expect(mocks.apiRequest.mock.calls.some(([path]) => path === '/pos/sales/s1/cancel')).toBe(false);
    await act(async () => { (dialog.querySelector('input[type="checkbox"]') as HTMLInputElement).click(); });
    expect(confirm.disabled).toBe(false);
    await act(async () => { dialog.querySelector('form')?.requestSubmit(); });
    const call = mocks.apiRequest.mock.calls.find(([path]) => path === '/pos/sales/s1/cancel');
    expect(call?.[1]).toMatchObject({ method: 'POST', body: { reason: 'خطأ', refundConfirmed: true } });
    expect(call?.[1].body).not.toHaveProperty('refundReference');
    expect(call?.[1].headers['Idempotency-Key']).toMatch(/^pos-/);
    expect(dialog.textContent).toContain('CN-KRT-000001');
  });

  it('sends the refund reference for a card sale', async () => {
    ['order.read', 'pos.cancel'].forEach((permission) => mocks.permissions.add(permission));
    const fallback = mocks.apiRequest.getMockImplementation();
    mocks.apiRequest.mockImplementation(async (path: string, init?: { method?: string }) =>
      (path === '/pos/sales/s1' ? { ...sold, method: 'CARD' } : fallback?.(path, init)));
    const view = await render(<OrdersPage isArabic />);
    await act(async () => { buttonNamed(view, 'عرض: INV-KRT-000001')?.click(); });
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    await act(async () => { buttonNamed(dialog, 'إلغاء البيع')?.click(); });
    await act(async () => { setValue(dialog.querySelector('textarea') as HTMLTextAreaElement, 'خطأ'); });
    await act(async () => { setValue(dialog.querySelector('input[dir="ltr"]') as HTMLInputElement, ' RF-991 '); });
    await act(async () => { (dialog.querySelector('input[type="checkbox"]') as HTMLInputElement).click(); });
    await act(async () => { dialog.querySelector('form')?.requestSubmit(); });
    const call = mocks.apiRequest.mock.calls.find(([path]) => path === '/pos/sales/s1/cancel');
    expect(call?.[1].body).toEqual({ reason: 'خطأ', refundConfirmed: true, refundReference: 'RF-991' });
  });
});
