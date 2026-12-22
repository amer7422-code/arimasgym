'use strict';

const { test, expect } = require('@playwright/test');

const branch = { id: 'branch-1', code: 'KRT1', name: 'الخرطوم', currency: 'SDG', timezone: 'Africa/Khartoum', isActive: true };
const report = {
  branch: { id: 'branch-1', name: 'الخرطوم', timezone: 'Africa/Khartoum' },
  period: { from: '2026-12-01', to: '2026-12-31' },
  totals: { successfulVisits: 12, uniqueMembers: 6, averageVisitsPerMember: 2, deniedAttempts: 3, guestVisits: null, guestDeniedAttempts: null },
  genderBasis: 'CURRENT_MEMBER_PROFILE',
  groupBy: 'DAY',
  genderDistribution: [
    { gender: 'MALE', members: 5, visits: 10, suppressed: false },
    { gender: 'FEMALE', members: null, visits: null, suppressed: true },
    { gender: 'UNSPECIFIED', members: null, visits: null, suppressed: true },
  ],
  trends: [{ date: '2026-12-19', periodEnd: '2026-12-19', successfulVisits: 12, uniqueMembers: 6, deniedAttempts: 3, guestVisits: null, guestDeniedAttempts: null, privacySuppressed: true }],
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
  await page.route('**/branches', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([branch]) }));
}
async function login(page) {
  await page.goto('/admin-v2/');
  await page.getByLabel('رقم الهاتف أو اسم المستخدم').fill('+249900000000');
  await page.getByLabel('كلمة المرور').fill('test-password');
  await page.getByRole('button', { name: 'دخول إلى النظام' }).click();
  await expect(page.getByRole('heading', { name: /مرحبًا/ })).toBeVisible();
}

test('attendance analytics renders branch metrics and privacy-suppressed gender groups', async ({ page }) => {
  await setup(page, ['attendance.analytics.read', 'attendance.analytics.all_branches', 'attendance.report.export']);
  const requests = [];
  await page.route('**/attendance/analytics/summary**', async (route) => {
    requests.push('summary');
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(report) });
  });
  await page.route('**/attendance/analytics/period-comparison**', async (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({
      branch: report.branch, currentPeriod: report.period, comparisonPeriod: { from: '2026-11-01', to: '2026-11-30' },
      genderBasis: 'CURRENT_MEMBER_PROFILE',
      changes: {
        successfulVisits: { current: 12, previous: 8, difference: 4, percentChange: 50 },
        uniqueMembers: { current: 6, previous: 4, difference: 2, percentChange: 50 },
        averageVisitsPerMember: { current: 2, previous: 2, difference: 0, percentChange: 0 },
        deniedAttempts: { current: 3, previous: 2, difference: 1, percentChange: 50 },
        guestVisits: { current: 1, previous: 0, difference: 1, percentChange: null },
        guestDeniedAttempts: { current: 0, previous: 0, difference: 0, percentChange: null },
      },
    }),
  }));
  await page.route('**/attendance/analytics/branches**', async (route) => {
    requests.push('branches');
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ period: report.period, branches: [report] }) });
  });
  await page.route('**/attendance/analytics/export**', async (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ format: 'CSV', filename: 'attendance-2026-12-01-to-2026-12-31', report }),
  }));
  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'تحليلات الحضور' }).click();
  await expect(page.getByRole('heading', { name: 'تحليلات الحضور' })).toBeVisible();
  await expect(page.getByRole('paragraph').filter({ hasText: /^الزيارات الناجحة$/ })).toBeVisible();
  await expect(page.getByText('12', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/مخفي لحماية الخصوصية/)).toHaveCount(5);
  await expect(page.getByRole('heading', { name: 'مقارنة الفترات' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'مقارنة الفروع' })).toBeVisible();
  expect(requests).toContain('summary');
  expect(requests).toContain('branches');
  await expect(page.getByRole('button', { name: 'تصدير Excel' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'طباعة / PDF' })).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'تصدير CSV' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain('.csv');
});

test('attendance analytics navigation is hidden without attendance.analytics.read', async ({ page }) => {
  await setup(page, ['report.view']);
  await login(page);
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'تحليلات الحضور' })).toHaveCount(0);
});

test('attendance analytics export controls require the separate export permission', async ({ page }) => {
  await setup(page, ['attendance.analytics.read']);
  await page.route('**/attendance/analytics/summary**', async (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(report),
  }));
  await page.route('**/attendance/analytics/period-comparison**', async (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({
      branch: report.branch, currentPeriod: report.period, comparisonPeriod: { from: '2026-11-01', to: '2026-11-30' },
      genderBasis: 'CURRENT_MEMBER_PROFILE', changes: {},
    }),
  }));
  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'تحليلات الحضور' }).click();
  await expect(page.getByRole('heading', { name: 'تحليلات الحضور' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'تصدير CSV' })).toHaveCount(0);
});
