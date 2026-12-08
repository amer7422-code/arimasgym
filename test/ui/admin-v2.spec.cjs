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


test('reception uses the existing branch-scoped API and displays the server decision', async ({ page }) => {
  const user = {
    id: 'owner-1',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['checkin.record'],
    branchPermissions: [{ branchId: null, permissions: ['checkin.record'] }],
  };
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
  await login(page);
  await page.getByRole('button', { name: 'الاستقبال والحضور' }).click();
  await expect(page.getByRole('heading', { name: 'الاستقبال وتسجيل الحضور' })).toBeVisible({ timeout: 5000 });
  await expect.poll(() => listBranches, { timeout: 5000 }).toContain('branch-1');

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
  await login(page);
  await page.getByRole('button', { name: 'الاستقبال والحضور' }).click();
  await expect.poll(() => branchRequests, { timeout: 5000 }).toContain('branch-1');
  await page.getByRole('combobox', { name: 'تغيير الفرع' }).selectOption('branch-2');
  await expect(page.getByText('عضو الفرع الجديد')).toBeVisible();
  await page.waitForTimeout(450);
  await expect(page.getByText('عضو الفرع الجديد')).toBeVisible();
  await expect(page.getByText('عضو الفرع القديم')).toHaveCount(0);
});

// NOTE: Repository file content omitted here for brevity would delete other tests; do not apply.
