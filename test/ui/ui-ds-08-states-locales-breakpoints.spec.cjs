'use strict';

/* global document, localStorage, setTimeout */

const { test, expect } = require('@playwright/test');

const branches = [
  { id: 'branch-1', code: 'KRT1', name: 'الخرطوم', isActive: true },
];

const emptyReports = {
  summary: { from: '2026-12-19', to: '2026-12-19', branches: [], total: null },
  expiring: [],
  debtors: [],
  trialBalance: [],
};

async function installApi(page, { permissions = ['report.view'], reportMode = 'empty' } = {}) {
  const user = {
    id: 'ui-ds-08-owner',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions,
    branchPermissions: [{ branchId: null, permissions }],
  };

  await page.route('**/auth/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/auth/staff/login') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accessToken: 'test-access', refreshToken: 'test-refresh' }) });
    }
    if (path === '/auth/refresh') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accessToken: 'renewed-access', refreshToken: 'renewed-refresh' }) });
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
    status: 200, contentType: 'application/json', body: JSON.stringify(branches),
  }));
  await page.route('**/dashboard-customization/access', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ enabled: false, source: 'DEFAULT' }),
  }));
  await page.route('**/dashboard-customization/settings', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ roles: ['OWNER', 'BRANCH_MANAGER', 'RECEPTIONIST', 'ACCOUNTANT', 'TRAINER', 'KIOSK'].map((role) => ({ role, enabled: false })), staffOverrides: [] }),
  }));
  await page.route('**/notifications**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], unreadCount: 0, truncated: false, receiving: [] }),
  }));
  await page.route('**/reports/**', async (route) => {
    if (reportMode === 'loading') await new Promise((resolve) => setTimeout(resolve, 350));
    if (reportMode === 'error') {
      return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ message: 'Forbidden' }) });
    }
    if (reportMode === 'server-error') {
      return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Reports unavailable' }) });
    }
    const pathname = new URL(route.request().url()).pathname;
    const payload = pathname.endsWith('/summary') ? emptyReports.summary
      : pathname.endsWith('/monthly') ? { month: '2026-12', branches: [], totalByCurrency: {} }
      : [];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
  });
}

async function login(page) {
  await page.goto('/admin/');
  await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible();
  await page.getByLabel('رقم الهاتف أو اسم المستخدم').fill('+249900000000');
  await page.getByLabel('كلمة المرور').fill('test-password');
  await page.getByRole('button', { name: 'دخول إلى النظام' }).click();
  const branchPicker = page.getByRole('heading', { name: 'اختر فرع العمل' });
  if (await branchPicker.isVisible().catch(() => false)) {
    await page.getByLabel('الفرع').selectOption('branch-1');
    await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();
  }
}

async function openReports(page) {
  // On phone and tablet widths the sidebar is off-canvas until its header control opens it.
  if ((page.viewportSize()?.width ?? 1280) < 1024) {
    await page.getByRole('button', { name: 'فتح القائمة' }).click();
  }
  const navigation = page.getByRole('navigation', { name: 'التنقل الرئيسي' });
  // Navigation groups are expanded by default; clicking the group would collapse it.
  await navigation.getByRole('button', { name: 'التقارير', exact: true }).click();
}

test.describe('UI-DS-08 locale, state and breakpoint regression', () => {
  test('language switch updates document language and direction in both directions', async ({ page }) => {
    await installApi(page);
    await login(page);

    await expect.poll(() => page.locator('html').getAttribute('lang')).toBe('ar');
    await expect.poll(() => page.locator('html').getAttribute('dir')).toBe('rtl');
    await page.getByRole('button', { name: 'تغيير اللغة' }).click();
    await expect.poll(() => page.locator('html').getAttribute('lang')).toBe('en');
    await expect.poll(() => page.locator('html').getAttribute('dir')).toBe('ltr');
    await expect(page.getByRole('button', { name: 'Change language' })).toBeVisible();

    await page.getByRole('button', { name: 'Change language' }).click();
    await expect.poll(() => page.locator('html').getAttribute('lang')).toBe('ar');
    await expect.poll(() => page.locator('html').getAttribute('dir')).toBe('rtl');
    expect(await page.evaluate(() => localStorage.getItem('arimas.locale'))).toBe('ar');
  });

  test('reports expose an accessible loading status while requests are pending', async ({ page }) => {
    await installApi(page, { reportMode: 'loading' });
    await login(page);
    await openReports(page);
    const status = page.getByRole('status');
    await expect(status).toBeVisible();
    await expect(status).toHaveAttribute('aria-live', 'polite');
    await expect(status).toHaveAttribute('aria-busy', 'true');
    await expect(status).toContainText('جارٍ تحميل التقارير');
  });

  test('reports show the explicit empty state after successful empty responses', async ({ page }) => {
    await installApi(page, { reportMode: 'empty' });
    await login(page);
    await openReports(page);
    await expect(page.locator('main div.text-sm.leading-relaxed.text-text-secondary').filter({ hasText: /^لا توجد بيانات للفترة المحددة\.$/ })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('reports show an alert rather than an empty state when the server denies access', async ({ page }) => {
    await installApi(page, { reportMode: 'error' });
    await login(page);
    await openReports(page);
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByRole('button', { name: 'إعادة المحاولة' })).toBeVisible();
    await expect(page.getByText('لا توجد بيانات للفترة المحددة.')).toHaveCount(0);
  });

  test('reports keep server failures distinct from empty results', async ({ page }) => {
    await installApi(page, { reportMode: 'server-error' });
    await login(page);
    await openReports(page);
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByText('لا توجد بيانات للفترة المحددة.')).toHaveCount(0);
  });

  test('staff without report.view do not receive the reports navigation entry', async ({ page }) => {
    await installApi(page, { permissions: ['member.read'] });
    await login(page);
    const navigation = page.getByRole('navigation', { name: 'التنقل الرئيسي' });
    await expect(navigation.getByRole('button', { name: 'التقارير والتحليلات', exact: true })).toHaveCount(0);
  });

  for (const width of [430, 768, 1024, 1280]) {
    test(`reports page stays within the viewport at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await installApi(page, { reportMode: 'empty' });
      await login(page);
      await openReports(page);
      await expect(page.getByRole('heading', { name: 'التقارير', level: 1 })).toBeVisible();
      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        document: document.documentElement.scrollWidth,
      }));
      expect(dimensions.document, 'document should not overflow horizontally').toBeLessThanOrEqual(dimensions.viewport);
    });
  }
});
