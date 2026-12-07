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

function traceReception(page, label) {
  page.on('console', (message) => process.stdout.write(`[${label}] browser ${message.type()}: ${message.text()}\n`));
  page.on('pageerror', (error) => process.stdout.write(`[${label}] pageerror: ${error.message}\n`));
  page.on('requestfailed', (request) => process.stdout.write(`[${label}] requestfailed: ${request.method()} ${request.url()} ${request.failure()?.errorText}\n`));
  page.on('request', (request) => {
    const url = request.url();
    if (['/auth/staff/login', '/auth/refresh', '/auth/me', '/branches', '/check-ins'].includes(new URL(url).pathname)) {
      process.stdout.write(`[${label}] request: ${request.method()} ${url}\n`);
    }
  });
  page.on('response', (response) => {
    const url = response.url();
    if (['/auth/staff/login', '/auth/refresh', '/auth/me', '/branches', '/check-ins'].includes(new URL(url).pathname)) {
      process.stdout.write(`[${label}] response: ${response.status()} ${url}\n`);
    }
  });
}

async function login(page) {
  process.stdout.write('[login] goto start\\n');
  await page.goto('/admin-v2/');
  process.stdout.write('[login] goto complete\\n');
  await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible();
  process.stdout.write('[login] heading visible\\n');
  await page.getByLabel('رقم الهاتف أو اسم المستخدم').fill('+249900000000');
  process.stdout.write('[login] username filled\\n');
  await page.getByLabel('كلمة المرور').fill('test-password');
  process.stdout.write('[login] password filled\\n');
  await page.getByRole('button', { name: 'دخول إلى النظام' }).click();
  process.stdout.write('[login] submit clicked\\n');
}


test('reception uses the existing branch-scoped API and displays the server decision', async ({ page }) => {
  const user = {
    id: 'owner-1',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['checkin.record'],
    branchPermissions: [{ branchId: null, permissions: ['checkin.record'] }],
  };
  traceReception(page, 'reception-workflow');
  await mockApi(page, user);
  const listBranches = [];
  const checkInBodies = [];
  await page.route('**/check-ins**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'GET') {
      const branchId = url.searchParams.get('branchId');
      listBranches.push(branchId);
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [{
            id: `decision-${branchId}`,
            decidedAt: '2026-12-07T10:30:00.000Z',
            result: 'DENIED',
            reason: 'NO_VALID_SUBSCRIPTION',
            reasonText: 'لا يوجد اشتراك ساري',
            method: 'MANUAL',
            member: { memberNo: 120, fullName: branchId === 'branch-1' ? 'عضو الخرطوم' : 'عضو أم درمان' },
          }],
          total: 1,
          page: Number(url.searchParams.get('page') || 1),
          pageSize: Number(url.searchParams.get('pageSize') || 50),
        }),
      });
    }
    const body = request.postDataJSON();
    checkInBodies.push(body);
    return route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        decisionId: 'decision-new',
        result: 'DENIED',
        reason: 'NO_VALID_SUBSCRIPTION',
        reasonText: 'لا يوجد اشتراك ساري',
        decidedAt: '2026-12-07T10:31:00.000Z',
        member: { id: 'member-120', memberNo: 120, fullName: 'عضو تجريبي' },
        balance: null,
        balanceCurrency: null,
        subscription: null,
      }),
    });
  });

  process.stdout.write('[reception-workflow] login start\n');
  await login(page);
  process.stdout.write('[reception-workflow] login submitted\n');
  await page.getByRole('button', { name: 'الاستقبال والحضور' }).click();
  process.stdout.write('[reception-workflow] navigation clicked\n');
  await expect(page.getByRole('heading', { name: 'الاستقبال وتسجيل الحضور' })).toBeVisible({ timeout: 5000 });
  process.stdout.write('[reception-workflow] reception heading visible\n');
  await expect.poll(() => listBranches, { timeout: 5000 }).toContain('branch-1');
  process.stdout.write('[reception-workflow] branch history requested\n');

  await page.getByLabel('رقم العضوية أو رمز QR').fill('120');
  await page.getByRole('button', { name: 'تسجيل الدخول' }).click();
  await expect(page.getByText('الدخول مرفوض')).toBeVisible();
  await expect(page.getByText('لا يوجد اشتراك ساري').first()).toBeVisible();
  expect(checkInBodies[0]).toEqual({ branchId: 'branch-1', memberNo: 120 });

  const qrToken = 'header.payload.signature';
  await page.getByLabel('رقم العضوية أو رمز QR').fill(qrToken);
  await page.getByRole('button', { name: 'تسجيل الدخول' }).click();
  await expect.poll(() => checkInBodies.length).toBe(2);
  expect(checkInBodies[1]).toEqual({ branchId: 'branch-1', qrToken });

  await page.getByRole('combobox', { name: 'تغيير الفرع' }).selectOption('branch-2');
  await expect.poll(() => listBranches).toContain('branch-2');
  await expect(page.getByText('عضو أم درمان')).toBeVisible();
});


test('late reception history from a previous owner branch cannot replace the new branch', async ({ page }) => {
  traceReception(page, 'reception-stale');
  await mockApi(page, {
    id: 'owner-1',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['checkin.record'],
    branchPermissions: [{ branchId: null, permissions: ['checkin.record'] }],
  });
  const branchRequests = [];
  await page.route('**/check-ins**', async (route) => {
    const url = new URL(route.request().url());
    const branchId = url.searchParams.get('branchId');
    branchRequests.push(branchId);
    if (branchId === 'branch-1') await page.waitForTimeout(350);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: [{
          id: `decision-${branchId}`,
          decidedAt: '2026-12-07T10:30:00.000Z',
          result: 'ALLOWED',
          reason: 'OK',
          reasonText: 'مسموح',
          method: 'MANUAL',
          member: { memberNo: 120, fullName: branchId === 'branch-1' ? 'عضو الفرع القديم' : 'عضو الفرع الجديد' },
        }],
        total: 1,
        page: 1,
        pageSize: 50,
      }),
    });
  });

  process.stdout.write('[reception-stale] login start\n');
  await login(page);
  process.stdout.write('[reception-stale] login submitted\n');
  await page.getByRole('button', { name: 'الاستقبال والحضور' }).click();
  process.stdout.write('[reception-stale] navigation clicked\n');
  await expect.poll(() => branchRequests, { timeout: 5000 }).toContain('branch-1');
  process.stdout.write('[reception-stale] branch-1 history requested\n');
  await page.getByRole('combobox', { name: 'تغيير الفرع' }).selectOption('branch-2');
  await expect(page.getByText('عضو الفرع الجديد')).toBeVisible();
  await page.waitForTimeout(450);
  await expect(page.getByText('عضو الفرع الجديد')).toBeVisible();
  await expect(page.getByText('عضو الفرع القديم')).toHaveCount(0);
});

test('reception navigation respects permissions for the selected branch', async ({ page }) => {
  await mockApi(page, {
    id: 'manager-1',
    fullName: 'مدير فرع',
    phone: '+249911111111',
    roles: ['BRANCH_MANAGER'],
    permissions: ['checkin.record', 'member.read'],
    branchPermissions: [
      { branchId: 'branch-1', permissions: ['checkin.record', 'member.read'] },
      { branchId: 'branch-2', permissions: ['member.read'] },
    ],
  });
  await login(page);
  await expect(page.getByRole('heading', { name: 'اختر فرع العمل' })).toBeVisible();
  await page.getByLabel('الفرع').selectOption('branch-2');
  await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();
  await expect(page.getByRole('button', { name: 'الاستقبال والحضور' })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'تغيير الفرع' })).toHaveCount(0);
});

test('admin-v2 serves external assets under the strict same-origin CSP', async ({ page }) => {
  const violations = [];
  page.on('console', (message) => {
    if (message.type() === 'error') violations.push(message.text());
  });
  await page.goto('/admin-v2/');
  await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible();
  const documentPolicy = {
    direction: await page.locator('html').getAttribute('dir'),
    inlineScripts: await page.locator('script:not([src])').count(),
    inlineStyles: await page.locator('[style]').count(),
  };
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

test('temporary-password change blocks branch lookup and dashboard access', async ({ page }) => {
  let branchesRequested = false;
  let passwordChanged = false;
  await page.route('**/auth/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/auth/staff/login') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ accessToken: 'temporary-access', refreshToken: 'temporary-refresh' }),
      });
    }
    if (path === '/auth/me') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'staff-temp',
          fullName: 'موظف جديد',
          phone: '+249933333333',
          roles: ['BRANCH_MANAGER'],
          permissions: ['member.read'],
          mustChangePassword: true,
        }),
      });
    }
    if (path === '/auth/password') {
      passwordChanged = true;
      return route.fulfill({ status: 204, body: '' });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route('**/branches', async (route) => {
    branchesRequested = true;
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await login(page);
  await expect(page.getByRole('heading', { name: 'تغيير كلمة المرور' })).toBeVisible();
  expect(branchesRequested).toBe(false);

  await page.getByLabel('كلمة المرور الحالية').fill('temporary-password-123');
  await page.getByLabel('كلمة المرور الجديدة', { exact: true }).fill('permanent-password-123');
  await page.getByLabel('تأكيد كلمة المرور الجديدة').fill('permanent-password-123');
  await page.getByRole('button', { name: 'حفظ كلمة المرور' }).click();

  await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible();
  await expect(page.getByText(/تم تغيير كلمة المرور/)).toBeVisible();
  expect(passwordChanged).toBe(true);
  expect(branchesRequested).toBe(false);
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

test('desktop sidebar stays on-screen in Arabic and English', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page, {
    id: 'owner-1',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['branch.manage', 'report.view'],
  });
  await login(page);

  const sidebar = page.locator('aside');
  async function expectSidebarInsideDesktopViewport() {
    await expect(sidebar).toBeVisible();
    const bounds = await sidebar.boundingBox();
    const viewport = page.viewportSize();
    expect(bounds).not.toBeNull();
    expect(viewport).not.toBeNull();
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
  }

  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expectSidebarInsideDesktopViewport();

  await page.getByRole('button', { name: 'تغيير اللغة' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expectSidebarInsideDesktopViewport();

  await page.getByRole('button', { name: 'Change language' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expectSidebarInsideDesktopViewport();
});
