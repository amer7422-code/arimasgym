'use strict';

const { test, expect } = require('@playwright/test');

const branches = [
  { id: 'branch-1', code: 'KRT1', name: 'الخرطوم', isActive: true },
  { id: 'branch-2', code: 'OMD1', name: 'أم درمان', isActive: true },
];

async function mockApi(page, user) {
  await page.route('**/auth/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/auth/staff/login') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ accessToken: 'test-access', refreshToken: 'test-refresh' }),
      });
    }
    if (path === '/auth/refresh') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ accessToken: 'renewed-access', refreshToken: 'renewed-refresh' }),
      });
    }
    if (path === '/auth/me') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user) });
    }
    if (path === '/auth/logout' || path === '/auth/password') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }
    return route.fulfill({ status: 404, body: '' });
  });

  await page.route('**/branches', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(branches),
  }));
}

async function login(page) {
  await page.goto('/admin-v2/');
  await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible();
  await page.getByLabel('رقم الهاتف أو اسم المستخدم').fill('+249900000000');
  await page.getByLabel('كلمة المرور').fill('test-password');
  await page.getByRole('button', { name: 'دخول إلى النظام' }).click();
}

test('admin-v2 serves external assets under the strict same-origin CSP', async ({ page }) => {
  const violations = [];
  page.on('console', (message) => {
    if (message.type() === 'error') violations.push(message.text());
  });
  await page.goto('/admin-v2/');
  await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible();
  const documentPolicy = await page.locator('html').evaluate(() => ({
    direction: document.documentElement.dir,
    inlineScripts: document.querySelectorAll('script:not([src])').length,
    inlineStyles: document.querySelectorAll('[style]').length,
  }));
  expect(documentPolicy).toEqual({ direction: 'rtl', inlineScripts: 0, inlineStyles: 0 });
  expect(violations).toEqual([]);
});

test('owner enters the dashboard directly and can switch branches on desktop and mobile', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['branch.manage', 'report.view'],
  });
  await login(page);

  await expect(page.getByRole('heading', { name: /مرحبًا/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'اختر فرع العمل' })).toHaveCount(0);
  const branchPicker = page.getByRole('combobox', { name: 'تغيير الفرع' });
  await expect(branchPicker).toBeVisible();
  await expect(page.getByText('الفرع النشط: الخرطوم')).toBeVisible();

  await branchPicker.selectOption('branch-2');
  await expect(page.getByText('الفرع النشط: أم درمان')).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(branchPicker).toBeVisible();
  await branchPicker.selectOption('branch-1');
  await expect(page.getByText('الفرع النشط: الخرطوم')).toBeVisible();
});

test('non-owner chooses an authorized branch before entering the dashboard and cannot switch it later', async ({ page }) => {
  await mockApi(page, {
    id: 'staff-1',
    fullName: 'مدير فرع',
    phone: '+249911111111',
    roles: ['BRANCH_MANAGER'],
    permissions: ['member.read', 'report.view'],
  });
  await login(page);

  await expect(page.getByRole('heading', { name: 'اختر فرع العمل' })).toBeVisible();
  await page.getByLabel('الفرع').selectOption('branch-2');
  await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();

  await expect(page.getByText('الفرع النشط: أم درمان')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'تغيير الفرع' })).toHaveCount(0);
});

test('non-owner branch context survives reload within the authenticated session', async ({ page }) => {
  await mockApi(page, {
    id: 'staff-2',
    fullName: 'موظف فرع',
    phone: '+249922222222',
    roles: ['RECEPTIONIST'],
    permissions: ['member.read'],
  });
  await login(page);
  await page.getByLabel('الفرع').selectOption('branch-2');
  await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();
  await expect(page.getByText('الفرع النشط: أم درمان')).toBeVisible();

  await page.reload();
  await expect(page.getByText('الفرع النشط: أم درمان')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'اختر فرع العمل' })).toHaveCount(0);
});
