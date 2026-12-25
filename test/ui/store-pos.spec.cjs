'use strict';

const { test, expect } = require('@playwright/test');

const branches = [{ id: 'branch-1', code: 'KRT1', name: 'الخرطوم', currency: 'SDG', timezone: 'Africa/Khartoum', isActive: true }];
const piece = { id: 'unit-piece', code: 'piece', nameAr: 'قطعة', nameEn: 'Piece', isSystem: true, isActive: true };
const water = {
  id: 'product-1', branchId: 'branch-1', name: 'مياه', code: null, price: '2500.00', currency: 'SDG', category: null,
  baseUnit: piece, showInPos: true, showInStore: false, status: 'ACTIVE', primaryImageId: null, imageCount: 0,
  barcodes: [{ id: 'bc-1', value: '4006381333931', symbology: 'EAN13' }], updatedAt: '2026-12-14T00:00:00.000Z',
  stock: { quantity: '5', lowStockThreshold: null, status: 'IN_STOCK' },
};
const sale = {
  id: 'sale-1', branchId: 'branch-1', status: 'COMPLETED', invoiceNo: 'INV-KRT1-000001', receiptNo: 'KRT1-000001', method: 'CARD',
  member: null, cashier: { id: 'staff-1', name: 'موظف تجريبي' }, itemCount: 1, total: '4500.00', currency: 'SDG',
  createdAt: '2026-12-14T09:00:00.000Z', invoiceId: 'invoice-1', reference: null, subtotal: '5000.00',
  discount: { type: 'AMOUNT', value: '500.00' }, discountTotal: '500.00',
  lines: [{ productId: 'product-1', name: 'مياه', quantity: '2', unitPrice: '2500.00', discount: '500.00', total: '4500.00' }], cancellation: null,
};
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function setup(page, permissions, sales) {
  const user = {
    id: 'staff-1', fullName: 'موظف تجريبي', phone: '+249900000000', roles: ['BRANCH_MANAGER'],
    permissions, branchPermissions: [{ branchId: 'branch-1', permissions }],
  };
  await page.route('**/auth/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/auth/me') return json(route, user);
    return json(route, { accessToken: 'a', refreshToken: 'b' });
  });
  await page.route('**/branches', (route) => json(route, branches));
  await page.route('**/dashboard-customization/access', (route) => json(route, { enabled: false, source: 'DEFAULT' }));
  await page.route('**/reports/summary**', (route) => json(route, { total: null, branches: [] }));
  await page.route('**/catalog/categories?**', (route) => json(route, []));
  await page.route('**/catalog/products?**', (route) => json(route, { items: [water], total: 1, page: 1, pageSize: 50 }));
  const heldOrders = [];
  const heldRecords = new Map();
  const heldClaims = new Map();
  const consumedClaims = new Map();
  await page.route('**/pos/held-orders**', async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === 'GET') return json(route, { orders: heldOrders });
    if (route.request().method() === 'POST' && url.pathname.endsWith('/claim')) {
      const body = route.request().postDataJSON();
      const id = url.pathname.split('/').at(-2);
      const order = heldRecords.get(id);
      const owner = heldClaims.get(id);
      const consumed = consumedClaims.get(id);
      if (!order) return json(route, { message: 'not found' }, 404);
      if (owner && owner !== body.claimToken && !consumed) {
        return json(route, { message: 'conflict' }, 409);
      }
      heldClaims.set(id, body.claimToken);
      return json(route, { ...order, claimExpiresAt: '2026-12-14T10:02:00.000Z' });
    }
    if (route.request().method() === 'POST' && url.pathname.endsWith('/confirm')) {
      const body = route.request().postDataJSON();
      const id = url.pathname.split('/').at(-2);
      if (heldClaims.get(id) !== body.claimToken && consumedClaims.get(id) !== body.claimToken) {
        return json(route, { message: 'conflict' }, 409);
      }
      consumedClaims.set(id, body.claimToken);
      const order = heldOrders.find((item) => item.id === id);
      if (order) order.recoveryAvailable = true;
      return json(route, { confirmed: true });
    }
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON();
      const order = {
        id: body.id, branchId: body.branchId, heldAt: '2026-12-14T10:00:00.000Z',
        heldBy: { id: 'staff-1', name: 'موظف تجريبي' },
        lines: body.lines.map((line) => ({ ...line, name: water.name })),
        member: null, discount: body.discount ?? null, method: body.method, reference: body.reference ?? '',
      };
      heldOrders.unshift(order);
      heldRecords.set(order.id, order);
      return json(route, order, 201);
    }
    if (route.request().method() === 'DELETE') {
      const id = url.pathname.split('/').pop();
      if (heldClaims.has(id) && !consumedClaims.has(id)) return json(route, { message: 'claimed' }, 409);
      if (consumedClaims.has(id) && url.searchParams.get('claimToken') !== heldClaims.get(id)) return json(route, { message: 'claim required' }, 409);
      const index = heldOrders.findIndex((order) => order.id === id);
      if (index >= 0) heldOrders.splice(index, 1);
      return json(route, { deleted: true });
    }
    return json(route, { message: 'unexpected method' }, 405);
  });
    await page.route('**/pos/sales**', (route) => sales(route));
  await page.goto('/admin-v2/');
  await page.getByLabel('رقم الهاتف أو اسم المستخدم').fill('+249900000000');
  await page.getByLabel('كلمة المرور').fill('test-password');
  await page.getByRole('button', { name: 'دخول إلى النظام' }).click();
  await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();
  await expect(page.getByRole('heading', { name: /مرحبًا/ })).toBeVisible();
}

test('the cashier sells from the point of sale with a discount and one idempotent request', async ({ page }) => {
  const posts = [];
  await setup(page, ['product.read', 'pos.sell', 'pos.discount', 'order.read'], (route) => {
    if (route.request().method() === 'POST') {
      posts.push({ body: route.request().postDataJSON(), key: route.request().headers()['idempotency-key'] });
      return json(route, sale, 201);
    }
    return json(route, { items: [sale], total: 1, page: 1, pageSize: 25 });
  });
  const sidebar = page.getByRole('complementary');
  await sidebar.hover();
  await sidebar.getByRole('button', { name: 'نقطة البيع' }).click();
  await page.mouse.move(640, 400);
  await expect(page).toHaveURL(/#\/store\/pos$/);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'نقطة البيع', level: 1 })).toBeVisible();

  await main.getByRole('button', { name: 'إضافة مياه إلى السلة' }).click();
  await main.getByRole('button', { name: 'زيادة: مياه' }).click();
  const cart = main.getByRole('complementary', { name: 'السلة' });
  await expect(cart.getByText('5,000.00 SDG').first()).toBeVisible();
  await cart.getByRole('textbox', { name: 'مبلغ' }).fill('500');
  await cart.getByRole('button', { name: 'بطاقة' }).click();
  await expect(cart.getByText('4,500.00 SDG')).toBeVisible();
  await cart.getByRole('button', { name: 'إتمام البيع' }).click();

  await expect(cart.getByRole('status')).toContainText('INV-KRT1-000001');
  expect(posts).toHaveLength(1);
  expect(posts[0].body).toEqual({
    branchId: 'branch-1', items: [{ productId: 'product-1', quantity: '2' }], discount: { type: 'AMOUNT', value: '500' }, method: 'CARD',
  });
  expect(posts[0].key).toMatch(/^pos-/);
  await expect(cart.getByText('السلة فارغة. اختر منتجًا لإضافته.')).toBeVisible();

  await main.getByRole('button', { name: 'الطلبات' }).click();
  await expect(page).toHaveURL(/#\/store\/orders$/);
  await expect(main.getByRole('heading', { name: 'إدارة الطلبات' })).toBeVisible();
  await expect(main.getByText('INV-KRT1-000001')).toBeVisible();
  await expect(main.getByText('زبون عابر')).toBeVisible();
});

test('orders can be cancelled with pos.cancel, and the menu hides what the role may not use', async ({ page }) => {
  const cancels = [];
  await setup(page, ['product.read', 'order.read', 'pos.cancel'], (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/cancel')) {
      cancels.push({ body: route.request().postDataJSON(), key: route.request().headers()['idempotency-key'] });
      return json(route, {
        ...sale, status: 'CANCELLED',
        cancellation: { at: '2026-12-14T10:00:00.000Z', by: { id: 'staff-1', name: 'موظف تجريبي' }, reason: 'طلب خاطئ', creditNoteNo: 'CN-KRT1-000001', refundReceiptNo: 'KRT1-000002' },
      });
    }
    if (url.pathname.endsWith('/sale-1')) return json(route, sale);
    return json(route, { items: [sale], total: 1, page: 1, pageSize: 25 });
  });
  const sidebar = page.getByRole('complementary');
  await sidebar.hover();
  await expect(sidebar.getByRole('button', { name: 'الطلبات' })).toBeVisible();
  await expect(sidebar.getByRole('button', { name: 'نقطة البيع' })).toHaveCount(0);
  await sidebar.getByRole('button', { name: 'الطلبات' }).click();
  await page.mouse.move(640, 400);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'عرض: INV-KRT1-000001' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('مياه')).toBeVisible();
  await dialog.getByRole('button', { name: 'إلغاء البيع' }).click();
  await dialog.getByLabel('سبب الإلغاء').fill('طلب خاطئ');
  const confirm = dialog.getByRole('button', { name: 'تأكيد الإلغاء' });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel('أؤكد أن المبلغ أُعيد للعميل فعليًا').check();
  await confirm.click();
  await expect(dialog.getByText('CN-KRT1-000001')).toBeVisible();
  expect(cancels).toHaveLength(1);
  expect(cancels[0].body).toEqual({ reason: 'طلب خاطئ', refundConfirmed: true });
  expect(cancels[0].key).toMatch(/^pos-/);
});

test('a held cart remains on the branch server across reload and is resumed from the point-of-sale menu', async ({ page }) => {
  const posts = [];
  await setup(page, ['product.read', 'pos.sell', 'order.read'], (route) => {
    if (route.request().method() === 'POST') posts.push(route.request().postDataJSON());
    return json(route, { items: [], total: 0, page: 1, pageSize: 25 });
  });
  await page.route('**/catalog/products/product-1', (route) => json(route, water));
  const sidebar = page.getByRole('complementary');
  await sidebar.hover();
  await sidebar.getByRole('button', { name: 'نقطة البيع' }).click();
  await page.mouse.move(640, 400);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'إضافة مياه إلى السلة' }).click();
  const cart = main.getByRole('complementary', { name: 'السلة' });
  await cart.getByRole('button', { name: 'تعليق الطلب' }).click();
  await expect(cart.getByText('السلة فارغة. اختر منتجًا لإضافته.')).toBeVisible();

  await page.reload();
  await page.getByRole('main').getByRole('button', { name: 'قائمة نقطة البيع' }).click();
  const menu = page.getByRole('dialog', { name: 'قائمة نقطة البيع' });
  await menu.getByRole('button', { name: 'الطلبات المعلقة' }).click();
  const held = page.getByRole('dialog', { name: 'الطلبات المعلقة' });
  await expect(held.getByText('مياه × 1')).toBeVisible();
  await held.getByRole('button', { name: 'استئناف' }).click();
  await expect(page.getByRole('main').getByRole('complementary', { name: 'السلة' }).getByText('2,500.00 SDG').first()).toBeVisible();
  expect(posts).toHaveLength(0);

  // The consumed tombstone remains recoverable until the cashier sells or discards this cart.
  await page.reload();
  await expect(page.getByRole('main').getByRole('complementary', { name: 'السلة' }).getByText('2,500.00 SDG').first()).toBeVisible();
  await page.getByRole('main').getByRole('complementary', { name: 'السلة' }).getByRole('button', { name: 'تفريغ السلة' }).click();
  await expect(page.getByRole('main').getByRole('complementary', { name: 'السلة' }).getByText('السلة فارغة. اختر منتجًا لإضافته.')).toBeVisible();
  expect(posts).toHaveLength(0);
});


test('UI-DS-08 point of sale stays usable without page overflow across phone, tablet and desktop in RTL and LTR', async ({ page }) => {
  await setup(page, ['product.read', 'pos.sell', 'order.read'], (route) => {
    if (route.request().method() === 'POST') return json(route, sale, 201);
    return json(route, { items: [sale], total: 1, page: 1, pageSize: 25 });
  });

  const sidebar = page.getByRole('complementary');
  await sidebar.hover();
  await sidebar.getByRole('button', { name: 'نقطة البيع' }).click();
  await page.mouse.move(640, 400);

  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'نقطة البيع', level: 1 })).toBeVisible();
  await main.getByRole('button', { name: 'إضافة مياه إلى السلة' }).click();
  const cart = main.getByRole('complementary', { name: 'السلة' });
  await expect(cart.getByText('2,500.00 SDG').first()).toBeVisible();

  const direction = () => page.evaluate(() => globalThis.getComputedStyle(globalThis.document.documentElement).direction);
  expect(await direction()).toBe('rtl');

  const assertResponsiveLayout = async (languageDirection) => {
    for (const viewport of [
      { width: 360, height: 740 },
      { width: 390, height: 844 },
      { width: 768, height: 900 },
      { width: 1024, height: 900 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      await expect(main.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(main.getByText('مياه').first()).toBeVisible();
      if (languageDirection === 'RTL') await expect(cart).toBeVisible();
      const overflow = await page.evaluate(() => (
        globalThis.document.documentElement.scrollWidth - globalThis.document.documentElement.clientWidth
      ));
      expect(overflow, `no page-level horizontal overflow at ${viewport.width}px in ${languageDirection}`)
        .toBeLessThanOrEqual(0);
    }
  };

  await assertResponsiveLayout('RTL');
  await page.getByRole('button', { name: 'تغيير اللغة' }).click();
  await expect.poll(direction).toBe('ltr');
  await assertResponsiveLayout('LTR');
});
