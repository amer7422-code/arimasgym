'use strict';

const { test, expect } = require('@playwright/test');

const branches = [{ id: 'branch-1', code: 'KRT1', name: 'الخرطوم', currency: 'SDG', isActive: true }];
const piece = { id: 'unit-piece', code: 'piece', nameAr: 'قطعة', nameEn: 'Piece', isSystem: true, isActive: true };
const product = {
  id: 'product-1', branchId: 'branch-1', name: 'قهوة', code: 'COF', price: '5000.00', currency: 'SDG',
  category: { id: 'cat-1', name: 'مشروبات' }, baseUnit: piece, showInPos: true, showInStore: false, status: 'ACTIVE',
  primaryImageId: null, imageCount: 0, barcodes: [{ id: 'bc-1', value: '4006381333931', symbology: 'EAN13' }], updatedAt: '2026-12-14T00:00:00.000Z',
  stock: { quantity: '5', lowStockThreshold: '6', status: 'LOW' },
};
const emptyProduct = { ...product, id: 'product-2', name: 'شاي', code: null, barcodes: [], stock: { quantity: '0', lowStockThreshold: null, status: 'OUT' } };
const category = { id: 'cat-1', branchId: 'branch-1', parentId: null, name: 'مشروبات', sortOrder: 0, status: 'ACTIVE', productCount: 1, childCount: 0, updatedAt: '2026-12-14T00:00:00.000Z' };
const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

async function setup(page, permissions) {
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
  await page.route('**/catalog/units', (route) => json(route, [piece]));
  await page.route('**/catalog/categories?**', (route) => json(route, [category]));
  await page.route('**/catalog/products?**', (route) => {
    const stock = new URL(route.request().url()).searchParams.get('stock');
    const items = stock === 'OUT' ? [emptyProduct] : [product, emptyProduct];
    return json(route, { items, total: items.length, page: 1, pageSize: 50 });
  });
  await page.route('**/inventory/low-stock?**', (route) => json(route, { count: 2, items: [] }));
  await page.goto('/admin-v2/');
  await page.getByLabel('رقم الهاتف أو اسم المستخدم').fill('+249900000000');
  await page.getByLabel('كلمة المرور').fill('test-password');
  await page.getByRole('button', { name: 'دخول إلى النظام' }).click();
  // Branch-scoped staff confirm their working branch first.
  await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();
  await expect(page.getByRole('heading', { name: /مرحبًا/ })).toBeVisible();
}

test('store menu opens products and categories with every action a manager is allowed', async ({ page }) => {
  await setup(page, ['product.read', 'product.create', 'product.update', 'product.delete', 'category.manage']);
  const sidebar = page.getByRole('complementary');
  await sidebar.hover();
  await expect(sidebar.getByText('المتجر')).toBeVisible();
  await sidebar.getByRole('button', { name: 'المنتجات' }).click();
  await expect(page).toHaveURL(/#\/store\/products$/);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'إدارة المنتجات' })).toBeVisible();
  await expect(main.getByText('قهوة')).toBeVisible();
  await expect(main.getByRole('button', { name: 'تعديل: قهوة' })).toBeVisible();
  await expect(main.getByRole('button', { name: 'حذف: قهوة' })).toBeVisible();

  await main.getByRole('button', { name: 'إضافة منتج' }).click();
  const dialog = page.getByRole('dialog', { name: 'منتج جديد' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('اسم المنتج')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  await main.getByRole('button', { name: 'الفئات' }).click();
  await expect(page).toHaveURL(/#\/store\/categories$/);
  await expect(main.getByRole('heading', { name: 'إدارة الفئات' })).toBeVisible();
  await expect(main.getByRole('button', { name: 'إضافة قسم' })).toBeVisible();
  await expect(main.getByText('مشروبات')).toBeVisible();

  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.document.documentElement.clientWidth);
    expect(overflow, `no horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
  }
});

test('a staff member with read-only store access sees no add, edit or delete', async ({ page }) => {
  await setup(page, ['product.read']);
  await page.goto('/admin-v2/#/store/products');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'إدارة المنتجات' })).toBeVisible();
  await expect(main.getByText('قهوة')).toBeVisible();
  await expect(main.getByRole('button', { name: 'إضافة منتج' })).toHaveCount(0);
  await expect(main.getByRole('button', { name: 'تعديل: قهوة' })).toHaveCount(0);
  await expect(main.getByRole('button', { name: 'حذف: قهوة' })).toHaveCount(0);
});

test('the store is hidden from staff without store access, also by direct link', async ({ page }) => {
  await setup(page, ['member.read']);
  await expect(page.getByRole('complementary').getByText('المتجر')).toHaveCount(0);
  await page.goto('/admin-v2/#/store/products');
  await expect(page.getByRole('heading', { name: /مرحبًا/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'إدارة المنتجات' })).toHaveCount(0);
});

test('stock status shows on every product with the low-stock count and filter', async ({ page }) => {
  await setup(page, ['product.read', 'stock.read']);
  await page.goto('/admin-v2/#/store/products');
  const main = page.getByRole('main');
  await expect(main.getByText('متبقي 5')).toBeVisible();
  await expect(main.locator('li').filter({ hasText: 'شاي' }).getByText('نفذت الكمية')).toBeVisible();
  await expect(main.getByRole('button', { name: '2 منتج مخزون منخفض' })).toBeVisible();
  await main.getByRole('combobox').nth(1).selectOption('OUT');
  await expect(main.getByText('قهوة')).toHaveCount(0);
  await expect(main.getByText('شاي')).toBeVisible();
});

test('without stock.read the list shows no stock information', async ({ page }) => {
  await setup(page, ['product.read']);
  await page.goto('/admin-v2/#/store/products');
  const main = page.getByRole('main');
  await expect(main.getByText('قهوة')).toBeVisible();
  await expect(main.getByText('منتج مخزون منخفض')).toHaveCount(0);
});
