'use strict';

const { test, expect } = require('@playwright/test');

const branches = [
  { id: 'branch-1', code: 'KRT1', name: 'الخرطوم', currency: 'SDG', timezone: 'Africa/Khartoum', isActive: true },
];

const member = {
  id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103',
  memberNo: 1001,
  fullName: 'عضو تجريبي',
  phone: '+249900000001',
  gender: 'MALE',
  birthDate: null,
  emergencyContactName: 'جهة طوارئ',
  emergencyContactPhone: '+249900000002',
  status: 'ACTIVE',
  notes: null,
  homeBranchId: 'branch-1',
  homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
  balance: '0.00',
  balanceCurrency: 'SDG',
  subscriptions: [],
  createdAt: '2026-12-01T10:00:00.000Z',
};

async function setup(page, permissions) {
  await page.route('**/auth/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/auth/staff/login') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accessToken: 'test-access', refreshToken: 'test-refresh' }) });
    }
    if (path === '/auth/refresh') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accessToken: 'renewed-access', refreshToken: 'renewed-refresh' }) });
    }
    if (path === '/auth/me') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000', roles: ['OWNER'],
        permissions, branchPermissions: [{ branchId: null, permissions }],
      }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.route('**/branches', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(branches) }));
  await page.route('**/members?*', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ items: [{ ...member, homeBranch: { code: 'KRT1', name: 'الخرطوم' } }], total: 1, page: 1, pageSize: 50 }),
  }));
  await page.route('**/members/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(member) }));
}

async function enterMembers(page) {
  await page.goto('/admin-v2/');
  await page.getByLabel('رقم الهاتف أو اسم المستخدم').fill('+249900000000');
  await page.getByLabel('كلمة المرور').fill('test-password');
  await page.getByRole('button', { name: 'دخول إلى النظام' }).click();
  await expect(page.getByRole('heading', { name: /مرحبًا/ })).toBeVisible();
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الأعضاء' }).click();
  await expect(page.getByRole('heading', { name: 'الأعضاء' })).toBeVisible();
  await page.getByRole('button', { name: 'عضو تجريبي' }).click();
  await expect(page.getByRole('heading', { name: 'عضو تجريبي' })).toBeVisible();
}

test('member profile shows only its own branch-scoped audit activity when audit.read is granted', async ({ page }) => {
  await setup(page, ['member.read', 'audit.read']);
  const auditRequests = [];
  await page.route('**/audit-logs**', async (route) => {
    const url = new URL(route.request().url());
    auditRequests.push({
      method: route.request().method(),
      branchId: url.searchParams.get('branchId'),
      entity: url.searchParams.get('entity'),
      entityId: url.searchParams.get('entityId'),
      pageSize: url.searchParams.get('pageSize'),
    });
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: [{
          id: 'audit-1',
          createdAt: '2026-12-08T03:00:00.000Z',
          action: 'MEMBER_UPDATED',
          entity: 'member',
          entityId: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103',
          actorUserId: 'staff-1',
          actorRoles: ['OWNER'],
        }],
        total: 1,
        page: 1,
        pageSize: 10,
      }),
    });
  });

  await enterMembers(page);
  await expect(page.getByRole('heading', { name: 'سجل نشاط العضو' })).toBeVisible();
  await expect(page.getByText('تم تحديث بيانات العضو')).toBeVisible();
  await expect.poll(() => auditRequests.length).toBe(1);
  expect(auditRequests).toEqual([{
    method: 'GET',
    branchId: 'branch-1',
    entity: 'member',
    entityId: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103',
    pageSize: '10',
  }]);
});

test('member profile never requests or renders audit activity without audit.read', async ({ page }) => {
  await setup(page, ['member.read']);
  const auditRequests = [];
  await page.route('**/audit-logs**', async (route) => {
    auditRequests.push(route.request().url());
    return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ message: 'Forbidden' }) });
  });

  await enterMembers(page);
  await expect(page.getByRole('heading', { name: 'سجل نشاط العضو' })).toHaveCount(0);
  await page.waitForTimeout(150);
  expect(auditRequests).toEqual([]);
});

test('member activity exposes a retry after a failed audit request', async ({ page }) => {
  await setup(page, ['member.read', 'audit.read']);
  let attempts = 0;
  await page.route('**/audit-logs**', async (route) => {
    attempts += 1;
    if (attempts === 1) {
      return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Audit service temporarily unavailable' }) });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: [{
          id: 'audit-recovered',
          createdAt: '2026-12-08T03:00:00.000Z',
          action: 'MEMBER_CREATED',
          entity: 'member',
          entityId: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103',
          actorUserId: null,
          actorRoles: ['OWNER'],
        }],
        total: 1,
        page: 1,
        pageSize: 10,
      }),
    });
  });

  await enterMembers(page);
  await expect(page.getByRole('alert').filter({ hasText: 'Audit service temporarily unavailable' })).toBeVisible();
  await page.getByRole('button', { name: 'إعادة المحاولة' }).click();
  await expect(page.getByText('تم إنشاء ملف العضو')).toBeVisible();
  expect(attempts).toBe(2);
});

test('member activity displays an explicit empty state when no member events exist', async ({ page }) => {
  await setup(page, ['member.read', 'audit.read']);
  await page.route('**/audit-logs**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 10 }),
  }));

  await enterMembers(page);
  await expect(page.getByText('لا توجد أحداث مسجلة لهذا العضو.')).toBeVisible();
});


test('member profile deep link loads the requested member without selecting from the list', async ({ page }) => {
  await setup(page, ['member.read']);
  const detailRequests = [];
  await page.route('**/members/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', async (route) => {
    detailRequests.push(route.request().method());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(member) });
  });

  await page.goto('/admin/#/members/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103');
  await page.getByLabel('رقم الهاتف أو اسم المستخدم').fill('+249900000000');
  await page.getByLabel('كلمة المرور').fill('test-password');
  await page.getByRole('button', { name: 'دخول إلى النظام' }).click();

  await expect(page.getByRole('heading', { name: 'عضو تجريبي' })).toBeVisible();
  await expect.poll(() => detailRequests.length).toBe(1);
  expect(detailRequests).toEqual(['GET']);
  await expect(page).toHaveURL(/#\/members\/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103$/);
});

test('member profile deep link is rejected before any profile request without member.read', async ({ page }) => {
  await setup(page, []);
  const detailRequests = [];
  await page.route('**/members/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', async (route) => {
    detailRequests.push(route.request().method());
    return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ message: 'Forbidden' }) });
  });

  await page.goto('/admin/#/members/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103');
  await page.getByLabel('رقم الهاتف أو اسم المستخدم').fill('+249900000000');
  await page.getByLabel('كلمة المرور').fill('test-password');
  await page.getByRole('button', { name: 'دخول إلى النظام' }).click();

  await expect(page.getByRole('heading', { name: /مرحبًا/ })).toBeVisible();
  await expect(page).toHaveURL(/#\/$/);
  await page.waitForTimeout(150);
  expect(detailRequests).toEqual([]);
});


test('member profile deep link follows browser back and forward navigation', async ({ page }) => {
  await setup(page, ['member.read']);
  await enterMembers(page);

  await page.goBack();
  await expect(page).toHaveURL(/#\/members$/);
  await expect(page.getByText('اختر عضوًا لعرض ملفه.')).toBeVisible();

  await page.goForward();
  await expect(page).toHaveURL(/#\/members\/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103$/);
  await expect(page.getByRole('heading', { name: 'عضو تجريبي' })).toBeVisible();
});


test('member profile deep link rejects non-UUID identifiers before any profile request', async ({ page }) => {
  await setup(page, ['member.read']);
  const detailRequests = [];
  await page.route('**/members/**', async (route) => {
    detailRequests.push(route.request().url());
    return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: 'Invalid member id' }) });
  });

  await page.goto('/admin/#/members/not-a-uuid');
  await page.getByLabel('رقم الهاتف أو اسم المستخدم').fill('+249900000000');
  await page.getByLabel('كلمة المرور').fill('test-password');
  await page.getByRole('button', { name: 'دخول إلى النظام' }).click();

  await expect(page.getByRole('heading', { name: /مرحبًا/ })).toBeVisible();
  await expect(page).toHaveURL(/#\/$/);
  await page.waitForTimeout(150);
  expect(detailRequests).toEqual([]);
});

test('on a phone the member file takes the place of the list, and a button leads back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page, ['member.read']);
  await page.goto('/admin/#/members');
  await page.getByLabel('رقم الهاتف أو اسم المستخدم').fill('+249900000000');
  await page.getByLabel('كلمة المرور').fill('test-password');
  await page.getByRole('button', { name: 'دخول إلى النظام' }).click();

  const inList = page.getByRole('table').getByRole('button', { name: 'عضو تجريبي' });
  await inList.click();
  await expect(page.getByRole('heading', { name: 'عضو تجريبي' })).toBeInViewport();
  await expect(inList).toBeHidden();

  await page.getByRole('button', { name: 'كل الأعضاء' }).click();
  await expect(page).toHaveURL(/#\/members$/);
  await expect(inList).toBeVisible();
  await expect(page.getByRole('heading', { name: 'عضو تجريبي' })).toBeHidden();
});
