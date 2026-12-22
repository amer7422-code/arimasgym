'use strict';

const { test, expect } = require('@playwright/test');

const branches = [
  { id: 'branch-1', code: 'KRT1', name: 'الخرطوم', currency: 'SDG', timezone: 'Africa/Khartoum', isActive: true },
];
const memberId = '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103';
const member = {
  id: memberId, memberNo: 1001, fullName: 'عضو تجريبي', phone: '+249900000001', gender: 'MALE',
  birthDate: null, emergencyContactName: null, emergencyContactPhone: null, status: 'ACTIVE',
  notes: null, homeBranchId: 'branch-1',
  homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
  balance: '0.00', balanceCurrency: 'SDG', subscriptions: [], createdAt: '2026-12-01T10:00:00.000Z',
};

async function setup(page, permissions) {
  await page.route('**/auth/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/auth/staff/login') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accessToken: 'test-access', refreshToken: 'test-refresh' }) });
    if (path === '/auth/refresh') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accessToken: 'renewed-access', refreshToken: 'renewed-refresh' }) });
    if (path === '/auth/me') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000', roles: ['OWNER'],
      permissions, branchPermissions: [{ branchId: null, permissions }],
    }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.route('**/branches', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(branches) }));
  await page.route('**/members?*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    items: [{ ...member, homeBranch: { code: 'KRT1', name: 'الخرطوم' } }], total: 1, page: 1, pageSize: 50,
  }) }));
  await page.route(`**/members/${memberId}`, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(member) }));
}
async function enterMember(page) {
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

test('member profile loads the read-only attendance calendar only with checkin.history.read', async ({ page }) => {
  await setup(page, ['member.read', 'checkin.history.read']);
  const requests = [];
  await page.route(`**/members/${memberId}/attendance-calendar**`, async (route) => {
    const url = new URL(route.request().url());
    requests.push({ branchId: url.searchParams.get('branchId'), from: url.searchParams.get('from'), to: url.searchParams.get('to') });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      memberId, branch: { id: 'branch-1', name: 'الخرطوم', timezone: 'Africa/Khartoum' },
      period: { from: '2026-12-01', to: '2026-12-31' },
      summary: { attendedDays: 1, allowedEntries: 2, deniedAttempts: 1 },
      days: [
        { date: '2026-12-01', allowedEntries: 0, deniedAttempts: 0, hasAttendance: false, status: 'NO_ACTIVITY' },
        { date: '2026-12-02', allowedEntries: 2, deniedAttempts: 1, hasAttendance: true, status: 'ATTENDED' },
      ],
    }) });
  });
  await enterMember(page);
  await expect(page.getByRole('heading', { name: 'تقويم حضور العضو' })).toBeVisible();
  await expect(page.getByText('أيام الحضور')).toBeVisible();
  await expect(page.getByText('الزيارات الناجحة')).toBeVisible();
  await expect.poll(() => requests.length).toBe(1);
  expect(requests[0].branchId).toBe('branch-1');
  expect(requests[0].from).toMatch(/^\d{4}-\d{2}-01$/);
});

test('member profile does not request or render attendance calendar without checkin.history.read', async ({ page }) => {
  await setup(page, ['member.read']);
  const requests = [];
  await page.route(`**/members/${memberId}/attendance-calendar**`, async (route) => {
    requests.push(route.request().url());
    return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ message: 'Forbidden' }) });
  });
  await enterMember(page);
  await expect(page.getByRole('heading', { name: 'تقويم حضور العضو' })).toHaveCount(0);
  expect(requests).toHaveLength(0);
});
