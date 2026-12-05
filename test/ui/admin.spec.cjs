const { test, expect } = require('@playwright/test');

const permissions = [
  'branch.manage', 'staff.manage', 'member.read', 'member.write', 'lead.manage',
  'plan.manage', 'subscription.sell', 'subscription.freeze', 'subscription.cancel',
  'discount.apply', 'payment.collect', 'payment.refund', 'cash.session',
  'checkin.record', 'report.view', 'import.run', 'audit.read',
];

function fixtures() {
  let branchRows = [
    { id: 'branch-1', code: 'KRT1', name: 'الخرطوم', timezone: 'Africa/Khartoum', currency: 'SDG', address: 'شارع 1', phone: '+249111111111', isActive: true },
    { id: 'branch-2', code: 'OMD1', name: 'أم درمان', timezone: 'Africa/Khartoum', currency: 'SDG', address: '', phone: '', isActive: true },
  ];
  let member = {
    id: 'member-1', memberNo: 17, fullName: 'عضو تجريبي', phone: '+249912345678',
    gender: null, birthDate: null, emergencyContactName: null, emergencyContactPhone: null,
    status: 'ACTIVE', notes: '', homeBranchId: 'branch-1',
    homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' }, balance: '15000.00', balanceCurrency: 'SDG', balances: [{ currency: 'SDG', balance: '15000.00' }], subscriptions: [],
    createdAt: '2026-12-05T00:00:00.000Z',
  };
  return {
    get branches() { return branchRows; },
    get member() { return member; },
    async route(route) {
      const request = route.request();
      const method = request.method();
      const url = new URL(request.url());
      const path = url.pathname;
      const json = (body, status = 200) => route.fulfill({
        status, contentType: 'application/json', body: JSON.stringify(body),
      });

      if (path === '/auth/refresh') return route.fulfill({ status: 401, body: '' });
      if (path === '/auth/staff/login') return json({ accessToken: 'test-access-token', refreshToken: 'test-refresh-token' });
      if (path === '/auth/me') return json({
        id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
        roles: ['OWNER'], permissions,
      });
      if (path === '/branches' && method === 'GET') return json(branchRows);
      if (path.startsWith('/branches/') && method === 'PATCH') {
        const id = path.split('/').pop();
        const body = request.postDataJSON();
        branchRows = branchRows.map((b) => b.id === id ? { ...b, ...body } : b);
        return json(branchRows.find((b) => b.id === id));
      }
      if (path === '/check-ins' && method === 'GET') return json([]);
      if (path === '/check-ins' && method === 'POST') return json({
        result: 'DENIED', reason: 'OUTSTANDING_BALANCE', reasonText: 'على العضو مبلغ مستحق',
        balance: '-25.00', balanceCurrency: 'USD',
        balances: [{ currency: 'SDG', balance: '15000.00' }, { currency: 'USD', balance: '-25.00' }],
        member: { id: member.id, memberNo: member.memberNo, fullName: member.fullName },
        subscription: null,
      }, 201);
      if (path === '/members' && method === 'GET') return json({
        total: 1, page: 1, pageSize: 50,
        items: [{
          id: member.id, memberNo: member.memberNo, fullName: member.fullName,
          phone: member.phone, status: member.status, homeBranchId: member.homeBranchId,
          homeBranch: { code: member.homeBranch.code, name: member.homeBranch.name },
        }],
      });
      if (path === '/members/member-1' && method === 'GET') return json(member);
      if (path === '/members/member-1' && method === 'PATCH') {
        member = { ...member, ...request.postDataJSON() };
        return json(member);
      }
      if (path === '/members/member-1/transfer' && method === 'POST') {
        const targetId = request.postDataJSON().homeBranchId;
        const target = branchRows.find((b) => b.id === targetId);
        member = { ...member, homeBranchId: targetId, homeBranch: { code: target.code, name: target.name } };
        return json(member);
      }
      if (path === '/plans') return json([]);
      if (path === '/staff') return json([]);
      if (path === '/reports/summary') return json({
        from: '2026-12-05', to: '2026-12-05',
        total: { revenue: '0.00', collectionsNet: '0.00', checkInsAllowed: 0, checkInsDenied: 0, newMembers: 0, newSubscriptions: 0 },
        branches: branchRows.map((b) => ({
          branch: { id: b.id, code: b.code, name: b.name, currency: b.currency },
          revenue: '0.00', collectionsNet: '0.00', checkInsAllowed: 0, checkInsDenied: 0, newMembers: 0,
        })),
      });
      if (path === '/reports/expiring') return json([]);
      if (path === '/reports/debtors') return json([{
        member: { id: 'member-1', memberNo: 17, fullName: 'عضو تجريبي', phone: '+249912345678' },
        currency: 'USD', balance: '100.00',
      }]);
      if (path === '/audit-logs') return json([{
        id: 'audit-1', action: 'MEMBER_UPDATED', entity: 'member', entityId: 'member-1',
        actorRoles: ['OWNER'], branchId: 'branch-1', requestId: 'req-1',
        createdAt: '2026-12-05T07:00:00.000Z',
      }]);
      if (path === '/reports/trial-balance') return json([{
        branch: 'KRT1', lines: [{ account: '1000', debit: '0.00', credit: '0.00' }],
        totalDebit: '0.00', totalCredit: '0.00', balanced: true,
      }]);
      return json({ message: `Unexpected mock request: ${method} ${path}` }, 404);
    },
  };
}

async function signIn(page, data) {
  await page.addInitScript(() => { globalThis.sessionStorage?.clear(); globalThis.localStorage?.clear(); });
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') pageErrors.push(message.text());
  });
  for (const pattern of [
    '**/auth/**', '**/branches**', '**/check-ins**', '**/members**',
    '**/plans**', '**/staff**', '**/reports/**', '**/audit-logs',
  ]) {
    await page.route(pattern, (route) => data.route(route));
  }
  await page.goto('/admin/');
  await page.waitForLoadState('networkidle');
  if (pageErrors.length) throw new Error(`Dashboard JavaScript errors: ${pageErrors.join(' | ')}`);
  await expect(page.locator('#login-view')).toBeVisible();
  await page.locator('#login-form input[name="login"]').fill('+249900000000');
  await page.locator('#login-form input[name="password"]').fill('test-password');
  await page.getByRole('button', { name: 'دخول' }).click();
  await expect(page.locator('#app-view')).toBeVisible();
}

test('owner can edit a branch from the administration screen', async ({ page }) => {
  const data = fixtures();
  await signIn(page, data);
  await page.getByRole('tab', { name: 'الإدارة' }).click();
  await page.getByRole('button', { name: 'تعديل' }).first().click();
  await page.getByLabel('اسم الفرع').fill('الخرطوم — محدث');
  await page.getByRole('button', { name: 'حفظ' }).click();
  await expect(page.getByRole('cell', { name: 'الخرطوم — محدث' })).toBeVisible();
});

test('owner can edit a member and transfer them to another branch', async ({ page }) => {
  const data = fixtures();
  await signIn(page, data);
  await page.getByRole('tab', { name: 'الأعضاء' }).click();
  await page.getByText('عضو تجريبي', { exact: true }).click();

  const editForm = page.locator('form').filter({ has: page.getByRole('heading', { name: 'تعديل بيانات العضو' }) });
  await editForm.locator('input[name="fullName"]').fill('عضو بعد التعديل');
  await editForm.getByRole('button', { name: 'حفظ بيانات العضو' }).click();
  await expect(page.getByText('عضو بعد التعديل', { exact: true })).toBeVisible();

  page.on('dialog', (dialog) => dialog.accept());
  const transferForm = page.locator('form').filter({ has: page.getByRole('button', { name: 'نقل العضو' }) });
  await transferForm.locator('select[name="homeBranchId"]').selectOption('branch-2');
  await transferForm.getByRole('button', { name: 'نقل العضو' }).click();
  expect(data.member.homeBranch.name).toBe('أم درمان');
  await expect(page.locator('#view p').filter({ hasText: 'أم درمان' })).toBeVisible();
  await expect(page.locator('#view p').filter({ hasText: 'SDG' })).toBeVisible();
});

test('reports screen renders trial balance and audit log sections', async ({ page }) => {
  const data = fixtures();
  await signIn(page, data);
  await page.getByRole('tab', { name: 'التقارير' }).click();
  await expect(page.getByRole('heading', { name: 'ميزان المراجعة' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'سجل التدقيق — آخر 200 حدث' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'MEMBER_UPDATED' })).toBeVisible();
  await expect(page.getByRole('cell', { name: '100.00 USD' })).toBeVisible();
  await expect(page.getByText('متوازن', { exact: true })).toBeVisible();
});


test('reception shows positive debt in another currency even when the branch currency has credit', async ({ page }) => {
  const data = fixtures();
  await signIn(page, data);
  await page.locator('input[name="q"]').fill('17');
  await page.getByRole('button', { name: 'تسجيل دخول' }).click();
  await expect(page.getByText('الدخول مرفوض')).toBeVisible();
  await expect(page.getByText(/مستحق 15000\.00 SDG/)).toBeVisible();
});
