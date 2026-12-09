'use strict';

const { test, expect } = require('@playwright/test');

const branch = {
  id: 'branch-1',
  code: 'KRT1',
  name: 'الخرطوم',
  currency: 'SDG',
  timezone: 'Africa/Khartoum',
  isActive: true,
};

const member = {
  id: 'member-1',
  memberNo: 1001,
  fullName: 'عضو تجريبي',
  phone: '+249900000001',
  gender: 'MALE',
  birthDate: null,
  emergencyContactName: null,
  emergencyContactPhone: null,
  status: 'ACTIVE',
  notes: null,
  homeBranchId: 'branch-1',
  homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
  balance: '0.00',
  balanceCurrency: 'SDG',
  subscriptions: [],
  createdAt: '2026-12-01T10:00:00.000Z',
};

async function signInToDeepLink(page, permissions) {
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
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'owner-1',
          fullName: 'مالك تجريبي',
          phone: '+249900000000',
          roles: ['OWNER'],
          permissions,
          branchPermissions: [{ branchId: null, permissions }],
        }),
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  await page.route('**/branches', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify([branch]),
  }));
  await page.route('**/members?*', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 50 }),
  }));
  await page.route('**/members/member-1', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(member),
  }));

  await page.goto('/admin/#/members/member-1');
  await page.getByLabel('رقم الهاتف أو اسم المستخدم').fill('+249900000000');
  await page.getByLabel('كلمة المرور').fill('test-password');
  await page.getByRole('button', { name: 'دخول إلى النظام' }).click();
  await expect(page.getByRole('heading', { name: 'عضو تجريبي' })).toBeVisible();
}

test('direct member deep link loads only that member activity when audit.read is granted', async ({ page }) => {
  await signInToDeepLink(page, ['member.read', 'audit.read']);

  const requests = [];
  await page.route('**/audit-logs**', async (route) => {
    const url = new URL(route.request().url());
    requests.push({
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
          entityId: 'member-1',
          actorUserId: 'staff-1',
          actorRoles: ['OWNER'],
        }],
        total: 1,
        page: 1,
        pageSize: 10,
      }),
    });
  });

  await expect(page.getByRole('heading', { name: 'سجل نشاط العضو' })).toBeVisible();
  await expect(page.getByText('تم تحديث بيانات العضو')).toBeVisible();
  await expect.poll(() => requests.length).toBe(1);
  expect(requests).toEqual([{
    method: 'GET',
    branchId: 'branch-1',
    entity: 'member',
    entityId: 'member-1',
    pageSize: '10',
  }]);
});

test('direct member deep link does not request audit data without audit.read', async ({ page }) => {
  await signInToDeepLink(page, ['member.read']);

  const requests = [];
  await page.route('**/audit-logs**', async (route) => {
    requests.push(route.request().url());
    return route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'Forbidden' }),
    });
  });

  await expect(page.getByRole('heading', { name: 'سجل نشاط العضو' })).toHaveCount(0);
  await page.waitForTimeout(150);
  expect(requests).toEqual([]);
});
