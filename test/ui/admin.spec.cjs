const { test, expect } = require('@playwright/test');
const { setTimeout: delay } = require('node:timers/promises');

const permissions = [
  'branch.manage', 'staff.manage', 'member.read', 'member.write', 'lead.manage',
  'plan.manage', 'subscription.sell', 'subscription.freeze', 'subscription.cancel',
  'discount.apply', 'payment.collect', 'payment.refund', 'invoice.read',
  'invoice.issue', 'credit_note.issue', 'payment.allocate', 'cash.session',
  'checkin.record', 'report.view', 'import.run', 'audit.read',
];

function fixtures() {
  const branches = [
    { id: 'branch-1', code: 'KRT1', name: 'الخرطوم', timezone: 'Africa/Khartoum', currency: 'SDG', address: '', phone: '', isActive: true },
    { id: 'branch-2', code: 'OMD1', name: 'أم درمان', timezone: 'Africa/Khartoum', currency: 'SDG', address: '', phone: '', isActive: true },
  ];
  let member = {
    id: 'member-1', memberNo: 17, fullName: 'عضو تجريبي', phone: '+249912345678',
    gender: null, birthDate: null, emergencyContactName: null, emergencyContactPhone: null,
    status: 'ACTIVE', notes: '', homeBranchId: 'branch-1',
    homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
    balance: '15000.00', balanceCurrency: 'SDG', subscriptions: [],
  };
  let staffRows = [{
    id: 'staff-1', fullName: 'موظف متعدد الفروع', phone: '+249911111111', email: null, status: 'ACTIVE',
    staffAssignments: [
      { role: 'RECEPTIONIST', branchId: 'branch-1', branch: { code: 'KRT1', name: 'الخرطوم' } },
      { role: 'TRAINER', branchId: 'branch-2', branch: { code: 'OMD1', name: 'أم درمان' } },
    ],
  }];
  let savedAssignments = null;
  let paymentAllocationCreated = false;
  let auditRequest = null;
  let trialBalanceRequest = null;
  let cashSessionRequest = null;
  let emptyMembers = false;
  let createdMember = null;
  let failMemberCreate = false;
  let memberCreateRequest = null;
  let emptyPayments = false;
  let failNextSummaryStatus = 0;
  let failNextPath = null;
  let summaryResponse = null;
  let allowRefresh = false;
  let delayNextBranch1Members = false;
  let authMe = {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'], permissions,
  };
  const auditRows = Array.from({ length: 26 }, (_, index) => ({
    id: `audit-${index + 1}`,
    action: index === 0 ? 'MEMBER_UPDATED' : 'PAYMENT_COLLECTED',
    entity: index === 0 ? 'member' : 'payment',
    entityId: index === 0 ? 'member-1' : `payment-${index}`,
    actorUserId: 'owner-1',
    actorRoles: ['OWNER'],
    branchId: 'branch-1',
    requestId: `request-${index + 1}`,
    data: index === 0
      ? { before: { fullName: 'الاسم السابق' }, after: { fullName: '<img src=x onerror=alert(1)>' } }
      : { amount: '5000.00', currency: 'SDG' },
    createdAt: '2026-12-06T08:00:00.000Z',
  }));
  const paymentDetail = {
    id: 'payment-1', kind: 'PAYMENT', receiptNo: 'KRT1-000002', memberId: 'member-1',
    member: { fullName: 'عضو تجريبي', memberNo: 17 }, branchId: 'branch-1',
    branch: { code: 'KRT1', name: 'الخرطوم' }, amount: '5000.00', currency: 'SDG',
    method: 'CARD', paidAt: '2026-12-05T08:00:00.000Z',
    unallocatedAmount: '5000.00', unallocatedCurrency: 'SDG', refunds: [], allocations: [],
  };
  const invoice = {
    id: 'invoice-1', invoiceNo: 'INV-KRT1-000001', branchId: 'branch-1',
    branch: { id: 'branch-1', code: 'KRT1', name: 'الخرطوم' },
    memberId: 'member-1', member: { id: 'member-1', memberNo: 17, fullName: 'عضو تجريبي', phone: '+249912345678' },
    source: 'SUBSCRIPTION_SALE', status: 'ISSUED', issueDate: '2026-12-05', dueDate: '2026-12-05',
    currency: 'SDG', subtotal: '15000.00', discountTotal: '0.00', taxTotal: '0.00',
    total: '15000.00', allocated: '10000.00', credited: '0.00', outstanding: '5000.00', isSettled: false,
  };
  return {
    get member() { return member; },
    get createdMember() { return createdMember; },
    get memberCreateRequest() { return memberCreateRequest; },
    get savedAssignments() { return savedAssignments; },
    get paymentAllocationCreated() { return paymentAllocationCreated; },
    get auditRequest() { return auditRequest; },
    get trialBalanceRequest() { return trialBalanceRequest; },
    get cashSessionRequest() { return cashSessionRequest; },
    set emptyMembers(value) { emptyMembers = value; },
    set failMemberCreate(value) { failMemberCreate = value; },
    set emptyPayments(value) { emptyPayments = value; },
    set failNextSummaryStatus(value) { failNextSummaryStatus = value; },
    set failNextPath(value) { failNextPath = value; },
    set summaryResponse(value) { summaryResponse = value; },
    set authMe(value) { authMe = value; },
    set allowRefresh(value) { allowRefresh = value; },
    set delayNextBranch1Members(value) { delayNextBranch1Members = value; },
    async route(route) {
      const request = route.request();
      const method = request.method();
      const url = new URL(request.url());
      const path = url.pathname;
      const json = (body, status = 200) => route.fulfill({
        status, contentType: 'application/json', body: JSON.stringify(body),
      });

      if (failNextPath === path && method === 'GET') {
        failNextPath = null;
        return json({ message: 'تعذر تحميل الشاشة' }, 403);
      }

      if (path === '/audit-logs' && method === 'GET') {
        auditRequest = Object.fromEntries(url.searchParams.entries());
        const filtered = auditRows.filter((row) =>
          (!auditRequest.branchId || row.branchId === auditRequest.branchId) &&
          (!auditRequest.entity || row.entity === auditRequest.entity) &&
          (!auditRequest.entityId || row.entityId === auditRequest.entityId));
        const page = Number(auditRequest.page || 1);
        const pageSize = Number(auditRequest.pageSize || 25);
        const start = (page - 1) * pageSize;
        return json({ items: filtered.slice(start, start + pageSize), total: filtered.length, page, pageSize });
      }
      if (path === '/auth/refresh') return allowRefresh
        ? json({ accessToken: 'refreshed-access-token', refreshToken: 'test-refresh-token' })
        : route.fulfill({ status: 401, body: '' });
      if (path === '/auth/staff/login') return json({ accessToken: 'test-access-token', refreshToken: 'test-refresh-token' });
      if (path === '/auth/me') return json(authMe);
      if (path === '/branches' && method === 'GET') {
        const includeInactive = url.searchParams.get('includeInactive') === 'true';
        return json(branches.filter((branch) => includeInactive || branch.isActive));
      }
      if (path.startsWith('/branches/') && method === 'PATCH') {
        const branchId = path.split('/').pop();
        const target = branches.find((branch) => branch.id === branchId);
        if (!target) return json({ message: 'Not found' }, 404);
        Object.assign(target, JSON.parse(request.postData() || '{}'));
        return json(target);
      }
      if (path === '/check-ins' && method === 'GET') return json({ items: [], total: 0, page: 1, pageSize: 50 });
      if (path === '/members' && method === 'GET') {
        const branchId = url.searchParams.get('branchId');
        if (branchId === 'branch-1' && delayNextBranch1Members) {
          delayNextBranch1Members = false;
          await delay(350);
        }
        const items = emptyMembers ? [] : [member, ...(createdMember ? [createdMember] : [])].map((m) => ({
          id: m.id, memberNo: m.memberNo, fullName: branchId === 'branch-2' ? 'عضو فرع أم درمان' : m.fullName,
          phone: m.phone, status: m.status, homeBranchId: m.homeBranchId,
          homeBranch: { code: m.homeBranch.code, name: m.homeBranch.name },
        }));
        return json({ total: items.length, page: 1, pageSize: 50, items });
      }
      if (path === '/members' && method === 'POST') {
        memberCreateRequest = JSON.parse(request.postData() || '{}');
        if (failMemberCreate) return json({ message: 'A member with this phone already exists' }, 409);
        createdMember = {
          id: 'member-2', memberNo: 18, fullName: memberCreateRequest.fullName,
          phone: memberCreateRequest.phone, gender: memberCreateRequest.gender || null,
          birthDate: null, emergencyContactName: memberCreateRequest.emergencyContactName || null,
          emergencyContactPhone: memberCreateRequest.emergencyContactPhone || null,
          status: 'ACTIVE', notes: '', homeBranchId: memberCreateRequest.homeBranchId,
          homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
          balance: '0.00', balanceCurrency: 'SDG', subscriptions: [],
        };
        return json(createdMember, 201);
      }
      if (path === '/members/member-1' && method === 'GET') return json(member);
      if (path === '/members/member-2' && method === 'GET') return json(createdMember);
      if (path === '/members/member-1/statement' && method === 'GET') return json([
        { postedAt: '2026-12-05T08:00:00.000Z', memo: 'SDG sale', sourceType: 'SUBSCRIPTION_SALE', charge: '15000.00', credit: '0.00', balance: '15000.00', currency: 'SDG' },
        { postedAt: '2026-12-05T09:00:00.000Z', memo: 'USD adjustment', sourceType: 'ADJUSTMENT', charge: '0.00', credit: '5.00', balance: '5.00', currency: 'USD' },
      ]);
      if (path === '/members/member-1' && method === 'PATCH') {
        member = { ...member, ...JSON.parse(request.postData() || '{}') };
        return json(member);
      }
      if (path === '/members/member-1/transfer' && method === 'POST') {
        const targetId = JSON.parse(request.postData() || '{}').homeBranchId;
        const target = branches.find((branch) => branch.id === targetId);
        member = { ...member, homeBranchId: targetId, homeBranch: { code: target.code, name: target.name, currency: target.currency } };
        return json(member);
      }
      if (path === '/plans') return json([]);
      if (path === '/invoices' && method === 'GET') return json({ items: [invoice], total: 1, page: 1, pageSize: 100 });
      if (path === '/payments' && method === 'GET') {
        if (emptyPayments) return json({ items: [], total: 0, page: 1, pageSize: 20 });
        const row = { ...paymentDetail };
        delete row.unallocatedAmount;
        delete row.unallocatedCurrency;
        delete row.refunds;
        delete row.allocations;
        return json({ items: [row], total: 1, page: 1, pageSize: 20 });
      }
      if (path === '/payments/payment-1' && method === 'GET') return json(paymentDetail);
      if (path === '/payments/payment-1/allocations' && method === 'POST') {
        paymentAllocationCreated = true;
        paymentDetail.unallocatedAmount = '0.00';
        paymentDetail.allocations = [{
          id: 'allocation-1', invoiceId: 'invoice-1', invoiceNo: 'INV-KRT1-000001', amount: '5000.00', currency: 'SDG',
        }];
        return json({ allocations: paymentDetail.allocations, unallocatedAmount: '0.00', currency: 'SDG' });
      }
      if (path === '/payment-allocations/allocation-1/reverse' && method === 'POST') {
        paymentAllocationCreated = false;
        paymentDetail.unallocatedAmount = '5000.00';
        paymentDetail.allocations = [];
        return json({ id: 'allocation-1', paymentId: 'payment-1', invoiceId: 'invoice-1', amount: '5000.00', reversedAt: '2026-12-05T10:00:00.000Z' });
      }
      if (path === '/invoices/invoice-1' && method === 'GET') return json({
        ...invoice,
        lines: [{ id: 'line-1', lineNo: 1, kind: 'SUBSCRIPTION', description: 'اشتراك شهري', quantity: '1.000', unitPrice: '15000.00', discount: '0.00', netAmount: '15000.00', taxCode: null, taxRate: '0.00', taxAmount: '0.00', lineTotal: '15000.00', revenueAccount: '4100', subscriptionId: 'sub-1' }],
        creditNotes: [],
        allocations: [{ id: 'allocation-1', paymentId: 'payment-1', receiptNo: 'KRT1-000001', amount: '10000.00', method: 'CASH', paidAt: '2026-12-05T08:00:00.000Z' }],
      });
      if (path === '/reports/summary') {
        if (failNextSummaryStatus) {
          const status = failNextSummaryStatus;
          failNextSummaryStatus = 0;
          return json({ message: 'غير مسموح بعرض التقرير' }, status);
        }
        return json(summaryResponse || { total: null, branches: [] });
      }
      if (path === '/reports/expiring' || path === '/reports/debtors') return json([]);
      if (path === '/reports/trial-balance' && method === 'GET') {
        trialBalanceRequest = Object.fromEntries(url.searchParams.entries());
        return json([{
          branch: 'KRT1',
          lines: [
            { account: '1100', debit: '15000.00', credit: '0.00' },
            { account: '4100', debit: '0.00', credit: '15000.00' },
          ],
          totalDebit: '15000.00', totalCredit: '15000.00', balanced: true,
        }]);
      }
      if (path === '/cash-sessions' && method === 'GET') {
        if (url.searchParams.get('open') === 'true') return json({ items: [], total: 0, page: 1, pageSize: 1 });
        cashSessionRequest = Object.fromEntries(url.searchParams.entries());
        const sessions = [
          {
            id: 'session-1', isOpen: false, openingFloat: '1000.00',
            openedAt: '2026-12-05T07:00:00.000Z', expectedCash: '6000.00',
            countedCash: '5900.00', difference: '-100.00',
            closedAt: '2026-12-05T15:00:00.000Z',
          },
          {
            id: 'session-2', isOpen: false, openingFloat: '500.00',
            openedAt: '2026-12-04T07:00:00.000Z', expectedCash: '500.00',
            countedCash: '500.00', difference: '0.00',
            closedAt: '2026-12-04T15:00:00.000Z',
          },
        ];
        const page = Number(url.searchParams.get('page') || 1);
        const pageSize = Number(url.searchParams.get('pageSize') || 20);
        const start = (page - 1) * pageSize;
        return json({ items: sessions.slice(start, start + pageSize), total: sessions.length, page, pageSize });
      }

      if (path === '/leads') return json({ items: [], total: 0, page: 1, pageSize: 50 });
      if (path === '/staff' && method === 'GET') return json(staffRows);
      if (path === '/staff/staff-1/assignments' && method === 'PUT') {
        savedAssignments = JSON.parse(request.postData() || '{}').assignments;
        staffRows = staffRows.map((staff) => staff.id === 'staff-1' ? {
          ...staff,
          staffAssignments: savedAssignments.map((assignment) => ({
            role: assignment.role,
            branchId: assignment.branchId,
            branch: assignment.branchId ? branches.find((branch) => branch.id === assignment.branchId) : null,
          })),
        } : staff);
        return json(staffRows[0]);
      }
      return json({ message: `Unexpected mock request: ${method} ${path}` }, 404);
    },
  };
}

async function signIn(page, data, selectedBranchId = 'branch-1') {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') pageErrors.push(message.text());
  });
  for (const pattern of [
    '**/auth/**', '**/branches**', '**/check-ins**', '**/members**',
    '**/plans**', '**/invoices**', '**/staff**', '**/reports/**',
    '**/cash-sessions**', '**/payments**', '**/payment-allocations/**', '**/leads**', '**/audit-logs**',
  ]) {
    await page.route(pattern, (route) => data.route(route));
  }
  await page.goto('/admin/');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('#login-view')).toBeVisible();
  await page.locator('#login-form input[name="login"]').fill('+249900000000');
  await page.locator('#login-form input[name="password"]').fill('test-password');
  await page.getByRole('button', { name: 'دخول' }).click();
  await expect.poll(async () =>
    (await page.locator('#branch-login-step').isVisible()) || (await page.locator('#app-view').isVisible())
  ).toBe(true);
  if (await page.locator('#branch-login-step').isVisible()) {
    await expect(page.locator('#login-branch-select option')).toHaveCount(2);
    await page.locator('#login-branch-select').selectOption(selectedBranchId);
    await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();
  }
  await expect(page.locator('#app-view')).toBeVisible();
  expect(pageErrors).toEqual([]);
}





test('owner branch switching reloads the active screen with the newly selected branch', async ({ page }) => {
  const data = fixtures();
  await signIn(page, data);
  await expect(page.locator('#branch-login-step')).toBeHidden();
  await expect(page.locator('#branch-switcher')).toBeVisible();
  await expect(page.locator('#branch-context')).toContainText('الخرطوم');

  const memberBranchRequests = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (request.method() === 'GET' && url.pathname === '/members') {
      memberBranchRequests.push(url.searchParams.get('branchId'));
    }
  });

  await page.getByRole('tab', { name: 'الأعضاء' }).click();
  await expect.poll(() => memberBranchRequests).toContain('branch-1');
  await page.locator('#branch-select').selectOption('branch-2');
  await expect(page.locator('#branch-context')).toContainText('أم درمان');
  await expect(page.locator('#branch-select')).toHaveValue('branch-2');
  await expect.poll(() => memberBranchRequests).toContain('branch-2');
});

test('non-owner selects a branch during login and cannot switch it inside the dashboard', async ({ page }) => {
  const data = fixtures();
  data.authMe = {
    id: 'staff-1', fullName: 'مدير فرع', phone: '+249911111111',
    roles: ['BRANCH_MANAGER'],
    permissions: ['member.read', 'report.view'],
    branchScope: { kind: 'some', branchIds: ['branch-1', 'branch-2'] },
    branchPermissions: [
      { branchId: 'branch-1', permissions: ['member.read', 'report.view'] },
      { branchId: 'branch-2', permissions: ['member.read'] },
    ],
  };
  await signIn(page, data, 'branch-2');
  await expect(page.locator('#branch-context')).toContainText('أم درمان');
  await expect(page.locator('#branch-switcher')).toBeHidden();
  await expect(page.locator('#branch-select')).toBeHidden();
  await expect(page.locator('#branch-login-step')).toBeHidden();
  await expect(page.locator('#app-view')).toBeVisible();
});

test('late response from previous branch cannot overwrite the newly selected branch view', async ({ page }) => {
  const data = fixtures();
  await signIn(page, data);
  data.delayNextBranch1Members = true;

  const firstBranchRequest = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return request.method() === 'GET' && url.pathname === '/members' && url.searchParams.get('branchId') === 'branch-1';
  });
  await page.getByRole('tab', { name: 'الأعضاء' }).click();
  await firstBranchRequest;

  await page.locator('#branch-select').selectOption('branch-2');
  await expect(page.locator('#view')).toContainText('عضو فرع أم درمان');
  await page.waitForTimeout(450);
  await expect(page.locator('#view')).toContainText('عضو فرع أم درمان');
  await expect(page.locator('#view')).not.toContainText('عضو تجريبي');
});

test('non-owner branch choice survives session refresh and page reload', async ({ page }) => {
  const data = fixtures();
  data.allowRefresh = true;
  data.authMe = {
    id: 'staff-1', fullName: 'مدير فرع', phone: '+249911111111',
    roles: ['BRANCH_MANAGER'],
    permissions: ['member.read', 'report.view'],
    branchScope: { kind: 'some', branchIds: ['branch-1', 'branch-2'] },
    branchPermissions: [
      { branchId: 'branch-1', permissions: ['member.read', 'report.view'] },
      { branchId: 'branch-2', permissions: ['member.read'] },
    ],
  };
  await signIn(page, data, 'branch-2');
  await expect(page.locator('#branch-context')).toContainText('أم درمان');

  await page.reload();
  await expect(page.locator('#app-view')).toBeVisible();
  await expect(page.locator('#branch-context')).toContainText('أم درمان');
  await expect(page.locator('#branch-switcher')).toBeHidden();
  await expect(page.locator('#branch-select')).toBeHidden();
});

test('plan prices per branch: owner sets one, and a sale offers only plans priced in the branch (F-53)', async ({ page }) => {
  const data = fixtures();
  await signIn(page, data);
  const base = { durationDays: 30, sessions: null, access: 'HOME_BRANCH', allowedBranchIds: [], maxFreezeDays: 30, isActive: true };
  const plans = [
    { ...base, id: 'plan-org', branchId: null, name: 'شهري عام', price: '15000.00', currency: 'SDG', branchPrices: [] },
    { ...base, id: 'plan-usd', branchId: null, name: 'دولاري', price: '20.00', currency: 'USD', branchPrices: [] },
  ];
  const puts = [];
  await page.route(/\/plans(\?.*)?$/, (route) => {
    const url = new URL(route.request().url());
    const branchId = url.searchParams.get('branchId');
    const at = (p) => (branchId && p.currency === 'SDG' ? { branchId, price: p.price, currency: 'SDG' } : null);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(plans.map((p) => ({ ...p, priceAtBranch: at(p) }))) });
  });
  await page.route('**/plans/plan-org/branch-prices/branch-2', (route) => {
    puts.push(route.request().postDataJSON());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...plans[0], priceAtBranch: null }) });
  });

  await page.getByRole('tab', { name: 'الأعضاء' }).click();
  await page.locator('input[name="q"]').fill('17');
  await page.getByRole('button', { name: 'بحث' }).click();
  await page.getByText('عضو تجريبي', { exact: true }).click();
  const planSelect = page.locator('select[name="planId"]');
  await expect(planSelect.locator('option')).toHaveCount(1);
  await expect(planSelect.locator('option')).toHaveText('شهري عام — 15000.00 SDG');

  await page.getByRole('tab', { name: 'الإدارة' }).click();
  const planRow = page.locator('#view tr').filter({ hasText: 'شهري عام' }).first();
  await planRow.getByRole('button', { name: 'أسعار الفروع' }).click();
  const branchRow = page.locator('#view tr:not([hidden]) table tr').filter({ hasText: 'أم درمان' });
  await branchRow.locator('input[name="price"]').fill('12000.00');
  await branchRow.getByRole('button', { name: 'حفظ' }).click();
  await expect(page.locator('#toast')).toContainText('12000.00');
  expect(puts).toEqual([{ price: '12000.00' }]);
});

test('owner can edit and transfer a member within visible branches', async ({ page }) => {
  const data = fixtures();
  await signIn(page, data);
  await page.getByRole('tab', { name: 'الأعضاء' }).click();
  await page.locator('input[name="q"]').fill('17');
  await page.getByRole('button', { name: 'بحث' }).click();
  await page.getByText('عضو تجريبي', { exact: true }).click();

  await page.getByRole('button', { name: 'تعديل بيانات العضو' }).click();
  const edit = page.locator('form').filter({ has: page.getByRole('heading', { name: 'تعديل بيانات العضو' }) });
  await edit.locator('input[name="fullName"]').fill('عضو بعد التعديل');
  const patchResponse = page.waitForResponse((response) => response.url().endsWith('/members/member-1') && response.request().method() === 'PATCH');
  await edit.getByRole('button', { name: 'حفظ التعديلات' }).click();
  const saved = await patchResponse;
  expect(saved.status()).toBe(200);
  await expect(page.locator('#view')).toContainText('عضو بعد التعديل');

  await page.getByRole('button', { name: 'كشف الحساب' }).click();
  await expect(page.locator('#view table.member-statement')).toContainText('SDG');
  await expect(page.locator('#view table.member-statement')).toContainText('USD');
  await expect(page.locator('#view table.member-statement thead')).toContainText('العملة');

  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'نقل إلى فرع آخر' }).click();
  const transfer = page.locator('form').filter({ has: page.getByRole('heading', { name: 'نقل العضو إلى فرع آخر' }) });
  await transfer.locator('select[name="homeBranchId"]').selectOption('branch-2');
  await transfer.getByRole('button', { name: 'تأكيد النقل' }).click();
  expect(data.member.homeBranch.name).toBe('أم درمان');
  await expect(page.locator('#view')).toContainText('أم درمان');
});

test('owner sets branch opening hours and adds and removes a closure (F-52)', async ({ page }) => {
  const data = fixtures();
  page.on('dialog', (dialog) => dialog.accept());
  await signIn(page, data);
  let schedule = { branchId: 'branch-1', timezone: 'Africa/Khartoum', openNow: true, weeklyHours: [], closures: [] };
  const sent = { hours: null, closure: null, deleted: false };
  // Registered after signIn, so these win over the generic /branches fixture route.
  await page.route('**/branches/branch-1/schedule', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(schedule) }));
  await page.route('**/branches/branch-1/hours', (route) => {
    sent.hours = route.request().postDataJSON();
    schedule = { ...schedule, openNow: false, weeklyHours: sent.hours.intervals };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(schedule) });
  });
  await page.route('**/branches/branch-1/closures', (route) => {
    sent.closure = route.request().postDataJSON();
    const c = { id: 'closure-1', ...sent.closure };
    schedule = { ...schedule, closures: [c] };
    return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(c) });
  });
  await page.route('**/branches/branch-1/closures/closure-1', (route) => {
    sent.deleted = route.request().method() === 'DELETE';
    schedule = { ...schedule, closures: [] };
    return route.fulfill({ status: 204, body: '' });
  });

  await page.getByRole('tab', { name: 'الإدارة' }).click();
  const branchRow = page.locator('#view tr').filter({ hasText: 'KRT1' }).first();
  await branchRow.getByRole('button', { name: 'المواعيد' }).click();
  await expect(page.getByRole('heading', { name: /مواعيد .* مفتوح الآن/ })).toBeVisible();

  await page.getByLabel('الأحد').fill('06:00-14:00, 16:00-23:00');
  await page.getByLabel('الجمعة').fill('14:00 to 22:00');
  await page.getByRole('button', { name: 'حفظ المواعيد' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'الجمعة' })).toBeVisible();
  expect(sent.hours).toBeNull();

  await page.getByLabel('الجمعة').fill('14:00-22:00');
  await page.getByRole('button', { name: 'حفظ المواعيد' }).click();
  await expect(page.getByRole('heading', { name: /مغلق الآن/ })).toBeVisible();
  expect(sent.hours).toEqual({ intervals: [
    { weekday: 0, opens: '06:00', closes: '14:00' },
    { weekday: 0, opens: '16:00', closes: '23:00' },
    { weekday: 5, opens: '14:00', closes: '22:00' },
  ] });
  await expect(page.getByLabel('الأحد')).toHaveValue('06:00-14:00, 16:00-23:00');

  await page.getByLabel('من').fill('2026-12-24');
  await page.getByLabel('إلى').fill('2026-12-25');
  await page.getByLabel('السبب').fill('عطلة رسمية');
  await page.getByRole('button', { name: 'إضافة إغلاق' }).click();
  await expect(page.locator('#view')).toContainText('عطلة رسمية');
  expect(sent.closure).toEqual({ startsOn: '2026-12-24', endsOn: '2026-12-25', reason: 'عطلة رسمية' });

  await page.locator('#view tr').filter({ hasText: 'عطلة رسمية' }).getByRole('button', { name: 'حذف' }).click();
  await expect(page.locator('#view')).toContainText('لا توجد أيام إغلاق قادمة');
  expect(sent.deleted).toBe(true);
});

test('owner can edit branch details and deactivate/reactivate a branch', async ({ page }) => {
  const data = fixtures();
  page.on('dialog', (dialog) => dialog.accept());
  await signIn(page, data);
  await page.getByRole('tab', { name: 'الإدارة' }).click();

  const branchRow = page.locator('#view tr').filter({ hasText: 'OMD1' }).first();
  await branchRow.getByRole('button', { name: 'تعديل' }).click();
  const editor = page.locator('#view tr').filter({ has: page.getByRole('button', { name: 'حفظ' }) });
  await editor.locator('input[name="name"]').fill('أم درمان - محدث');
  await editor.locator('input[name="address"]').fill('شارع النيل');
  await editor.locator('input[name="phone"]').fill('+249900000099');
  await editor.locator('select[name="isActive"]').selectOption('false');

  const deactivate = page.waitForResponse((response) => response.url().endsWith('/branches/branch-2') && response.request().method() === 'PATCH');
  await editor.getByRole('button', { name: 'حفظ' }).click();
  expect((await deactivate).status()).toBe(200);
  await expect(page.locator('#view')).toContainText('أم درمان - محدث');
  await expect(page.locator('#view')).toContainText('معطّل');
  await expect(page.locator('#branch-select option[value="branch-2"]')).toHaveCount(0);

  const updatedRow = page.locator('#view tr').filter({ hasText: 'OMD1' }).first();
  await updatedRow.getByRole('button', { name: 'تعديل' }).click();
  const reactivateEditor = page.locator('#view tr').filter({ has: page.getByRole('button', { name: 'حفظ' }) });
  await reactivateEditor.locator('select[name="isActive"]').selectOption('true');
  const reactivate = page.waitForResponse((response) => response.url().endsWith('/branches/branch-2') && response.request().method() === 'PATCH');
  await reactivateEditor.getByRole('button', { name: 'حفظ' }).click();
  expect((await reactivate).status()).toBe(200);
  await expect(page.locator('#branch-select option[value="branch-2"]')).toHaveCount(1);
});

test('owner can inspect a payment, allocate its unallocated credit and reverse that allocation', async ({ page }) => {
  const data = fixtures();
  page.on('dialog', (dialog) => dialog.accept());
  await signIn(page, data);
  await page.getByRole('tab', { name: 'الصندوق والمدفوعات' }).click();

  await page.getByRole('button', { name: 'تفاصيل' }).click();
  const details = page.locator('#view .payment-detail');
  await expect(details).toContainText('5000.00');
  await expect(details).toContainText('SDG');
  await details.locator('select[name="invoiceId"]').selectOption('invoice-1');

  const allocate = page.waitForResponse((response) => response.url().endsWith('/payments/payment-1/allocations') && response.request().method() === 'POST');
  await details.getByRole('button', { name: 'تخصيص الدفعة' }).click();
  expect((await allocate).status()).toBe(200);
  await expect(details).toContainText('0.00');
  expect(data.paymentAllocationCreated).toBe(true);

  const reverse = page.waitForResponse((response) => response.url().endsWith('/payment-allocations/allocation-1/reverse') && response.request().method() === 'POST');
  await details.getByRole('button', { name: 'فك التخصيص' }).click();
  expect((await reverse).status()).toBe(200);
  await expect(details).toContainText('5000.00');
  expect(data.paymentAllocationCreated).toBe(false);
});

test('invoice tab lists invoices and displays allocation details', async ({ page }) => {
  const data = fixtures();
  await signIn(page, data);
  await page.getByRole('tab', { name: 'الفواتير' }).click();
  await page.getByText('INV-KRT1-000001', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'INV-KRT1-000001' })).toBeVisible();
  await expect(page.locator('#view .no-print table').first()).toContainText('اشتراك شهري');
  await expect(page.getByText('KRT1-000001', { exact: true })).toBeVisible();
});


test('staff with an administrator-issued temporary password must change it before dashboard access', async ({ page }) => {
  let branchesRequested = false;
  let passwordChanged = false;
  await page.route('**/auth/staff/login', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ accessToken: 'temporary-access', refreshToken: 'temporary-refresh' }),
  }));
  await page.route('**/auth/me', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      id: 'staff-1', phone: '+249900000001', fullName: 'موظف تجريبي',
      mustChangePassword: true, roles: ['BRANCH_MANAGER'], permissions: ['member.read'],
      branchScope: { kind: 'some', branchIds: ['branch-1'] }, assignments: [],
    }),
  }));
  await page.route('**/auth/password', async (route) => {
    passwordChanged = true;
    await route.fulfill({ status: 204, body: '' });
  });
  await page.route('**/branches', async (route) => {
    branchesRequested = true;
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto('/');
  await page.getByLabel('الهاتف أو البريد').fill('+249900000001');
  await page.getByLabel('كلمة المرور').fill('temporary-password-123');
  await page.getByRole('button', { name: 'دخول' }).click();

  await expect(page.getByRole('heading', { name: 'يجب تغيير كلمة المرور المؤقتة' })).toBeVisible();
  await expect(page.locator('.branch-pick')).toBeHidden();
  expect(branchesRequested).toBe(false);

  await page.getByLabel('كلمة المرور الحالية').fill('temporary-password-123');
  await page.getByLabel('كلمة المرور الجديدة (12 حرفاً على الأقل)').fill('permanent-password-123');
  await page.getByLabel('تأكيد كلمة المرور الجديدة').fill('permanent-password-123');
  await page.getByRole('button', { name: 'حفظ' }).click();

  await expect(page.locator('#login-view')).toBeVisible();
  await expect(page.locator('#login-error')).toContainText('تم تغيير كلمة المرور');
  expect(passwordChanged).toBe(true);
  expect(branchesRequested).toBe(false);
});


test('owner can add, remove and save multiple staff role/branch assignments', async ({ page }) => {
  const data = fixtures();
  page.on('dialog', (dialog) => dialog.accept());
  await signIn(page, data);
  await page.getByRole('tab', { name: 'الإدارة' }).click();
  const staffRow = page.locator('#view tr').filter({ hasText: 'موظف متعدد الفروع' });
  await staffRow.getByRole('button', { name: 'تعديل' }).click();

  const assignmentCard = page.locator('#view .card').filter({ has: page.getByRole('heading', { name: 'الأدوار والفروع' }) });
  await expect(assignmentCard.locator('[data-assignment-row]')).toHaveCount(2);
  await assignmentCard.getByRole('button', { name: 'إضافة دور وفرع' }).click();
  await expect(assignmentCard.locator('[data-assignment-row]')).toHaveCount(3);

  const added = assignmentCard.locator('[data-assignment-row]').nth(2);
  await added.locator('select[name="role"]').selectOption('ACCOUNTANT');
  await added.locator('select[name="branchId"]').selectOption('branch-1');
  await assignmentCard.locator('[data-assignment-row]').nth(0).getByRole('button', { name: 'حذف' }).click();
  await expect(assignmentCard.locator('[data-assignment-row]')).toHaveCount(2);

  const responsePromise = page.waitForResponse((response) => response.url().endsWith('/staff/staff-1/assignments') && response.request().method() === 'PUT');
  await assignmentCard.getByRole('button', { name: 'حفظ جميع التعيينات' }).click();
  const response = await responsePromise;
  expect(response.status()).toBe(200);
  expect(data.savedAssignments).toEqual([
    { role: 'TRAINER', branchId: 'branch-2' },
    { role: 'ACCOUNTANT', branchId: 'branch-1' },
  ]);
});


test('owner can print an issued invoice with immutable document totals and currency', async ({ page }) => {
  await page.addInitScript("window.print = () => { document.documentElement.dataset.printInvoked = 'true'; };");
  const data = fixtures();
  await signIn(page, data);
  await page.getByRole('tab', { name: 'الفواتير' }).click();
  await page.locator('#view tr.clickable').filter({ hasText: 'INV-KRT1-000001' }).click();

  const printView = page.locator('#invoice-print');
  await expect(printView).toContainText('ARIMAS GYM');
  await expect(printView).toContainText('INV-KRT1-000001');
  await expect(printView).toContainText('عضو تجريبي');
  await expect(printView).toContainText('اشتراك شهري');
  await expect(printView).toContainText('SDG');
  await expect(printView).toContainText('15,000.00');
  await expect(printView).toContainText('هذه نسخة مطبوعة من الفاتورة');

  await page.getByRole('button', { name: 'طباعة الفاتورة' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-print-invoked', 'true');
});


test('owner can filter, paginate and safely inspect branch-scoped audit logs', async ({ page }) => {
  const data = fixtures();
  await signIn(page, data);
  await page.getByRole('tab', { name: 'سجل التدقيق' }).click();

  await expect(page.getByRole('heading', { name: 'سجل التدقيق — الخرطوم' })).toBeVisible();
  await expect(page.locator('#view')).toContainText('صفحة 1 من 2');
  await expect(page.locator('#view')).toContainText('MEMBER_UPDATED');
  expect(data.auditRequest).toMatchObject({ branchId: 'branch-1', page: '1', pageSize: '25' });

  await page.getByRole('button', { name: 'التالي' }).click();
  await expect(page.locator('#view')).toContainText('صفحة 2 من 2');

  await page.locator('#view input[name="entity"]').fill('member');
  await page.locator('#view input[name="entityId"]').fill('member-1');
  await page.getByRole('button', { name: 'بحث' }).click();
  await expect(page.locator('#view')).toContainText('صفحة 1 من 1 · 1 سجل');
  expect(data.auditRequest).toMatchObject({ branchId: 'branch-1', entity: 'member', entityId: 'member-1', page: '1' });

  await page.getByRole('button', { name: 'عرض البيانات' }).click();
  const payload = page.locator('#audit-detail pre');
  await expect(payload).toContainText('<img src=x onerror=alert(1)>');
  await expect(payload).toBeVisible();
});


test('owner can view the selected branch trial balance and its debit-credit status', async ({ page }) => {
  const data = fixtures();
  await signIn(page, data);
  await page.getByRole('tab', { name: 'التقارير' }).click();

  const panel = page.locator('#view .card').filter({ has: page.getByRole('heading', { name: 'ميزان المراجعة' }) });
  await expect(panel).toContainText('الفرع: الخرطوم');
  await expect(panel).toContainText('العملة: SDG');
  await expect(panel).toContainText('1100');
  await expect(panel).toContainText('4100');
  await expect(panel).toContainText('15,000.00');
  await expect(panel.getByRole('status')).toContainText('متوازن');
  expect(data.trialBalanceRequest).toEqual({ branchId: 'branch-1' });
});


test('owner can review branch cash-session history and closing reconciliation values', async ({ page }) => {
  const data = fixtures();
  await signIn(page, data);
  await page.getByRole('tab', { name: 'الصندوق والمدفوعات' }).click();

  const history = page.locator('#view .card').filter({ has: page.getByRole('heading', { name: 'سجل جلسات الصندوق' }) });
  await expect(history).toContainText('الفرع الخرطوم');
  await expect(history).toContainText('SDG');
  await expect(history).toContainText('مغلق');
  await expect(history).toContainText('6,000.00');
  await expect(history).toContainText('5,900.00');
  await expect(history).toContainText('-100.00');
  expect(data.cashSessionRequest).toEqual({ branchId: 'branch-1', page: '1', pageSize: '20' });
});


test('core lists show explicit empty states instead of blank tables', async ({ page }) => {
  const data = fixtures();
  data.emptyMembers = true;
  data.emptyPayments = true;
  await signIn(page, data);

  await page.getByRole('tab', { name: 'الاستقبال' }).click();
  await expect(page.locator('#view')).toContainText('لا توجد حركات حضور لهذا الفرع اليوم');

  await page.getByRole('tab', { name: 'الأعضاء' }).click();
  await expect(page.locator('#view')).toContainText('لا يوجد أعضاء مسجلون في هذا الفرع بعد');

  await page.getByRole('tab', { name: 'العملاء المحتملون' }).click();
  await expect(page.locator('#view')).toContainText('لا يوجد عملاء محتملون مسجلون بعد');

  await page.getByRole('tab', { name: 'الصندوق والمدفوعات' }).click();
  await expect(page.locator('#view')).toContainText('لا توجد مدفوعات مسجلة لهذا الفرع اليوم');
});


test('dashboard retries a report after a server permission error', async ({ page }) => {
  const data = fixtures();
  data.failNextSummaryStatus = 403;
  await signIn(page, data);
  await page.getByRole('tab', { name: 'التقارير' }).click();
  const alert = page.locator('#view [role="alert"]');
  await expect(alert).toContainText('403: غير مسموح بعرض التقرير');
  await alert.getByRole('button', { name: 'إعادة المحاولة' }).click();
  await expect(page.locator('#view')).toContainText('حسب الفرع');
  await expect(page.locator('#view')).toContainText('ميزان المراجعة');
});


test('owner can create a member and sees the server-created profile', async ({ page }) => {
  const data = fixtures();
  await signIn(page, data);
  await page.getByRole('tab', { name: 'الأعضاء' }).click();
  const form = page.locator('#view form').filter({ has: page.getByRole('heading', { name: 'عضو جديد' }) });
  await form.locator('input[name="fullName"]').fill('عضو جديد من الاختبار');
  await form.locator('input[name="phone"]').fill('+249911223344');
  const created = page.waitForResponse((response) => response.url().endsWith('/members') && response.request().method() === 'POST');
  await form.getByRole('button', { name: 'إضافة' }).click();
  expect((await created).status()).toBe(201);
  expect(data.memberCreateRequest).toMatchObject({ fullName: 'عضو جديد من الاختبار', phone: '+249911223344', homeBranchId: 'branch-1' });
  await expect(page.locator('#view')).toContainText('18 — عضو جديد من الاختبار');
});

test('member duplicate-phone conflict is shown without a false success', async ({ page }) => {
  const data = fixtures();
  data.failMemberCreate = true;
  await signIn(page, data);
  await page.getByRole('tab', { name: 'الأعضاء' }).click();
  const form = page.locator('#view form').filter({ has: page.getByRole('heading', { name: 'عضو جديد' }) });
  await form.locator('input[name="fullName"]').fill('اسم مكرر');
  await form.locator('input[name="phone"]').fill('+249912345678');
  await form.getByRole('button', { name: 'إضافة' }).click();
  await expect(page.locator('#toast')).toContainText('409: A member with this phone already exists');
  await expect(page.locator('#view')).not.toContainText('أُضيف العضو رقم');
  expect(data.createdMember).toBeNull();
});


test('report summary displays amounts grouped by currency', async ({ page }) => {
  const data = fixtures();
  data.summaryResponse = {
    total: null,
    branches: [{
      branch: { id: 'branch-1', code: 'KRT1', name: 'فرع الخرطوم', currency: 'SDG' },
      revenue: '10000.00',
      revenueCurrency: 'SDG',
      revenueByCurrency: { SDG: '10000.00', USD: '125.00' },
      collectionsCurrency: 'SDG',
      collectionsNet: '20000.00',
      collectionsByCurrency: { SDG: { net: '20000.00', byMethod: { CASH: '20000.00' } } },
      checkInsAllowed: 2, checkInsDenied: 0, newMembers: 1, newSubscriptions: 1,
    }],
  };
  await signIn(page, data);
  await page.getByRole('tab', { name: 'التقارير' }).click();
  const report = page.locator('#view');
  await expect(report).toContainText('الإيراد حسب العملة');
  await expect(report).toContainText('التحصيل حسب العملة');
  await expect(report).toContainText('USD');
  await expect(report).toContainText('SDG');
});



test('primary dashboard screens show accessible retryable errors on initial load', async ({ page }) => {
  const data = fixtures();
  await signIn(page, data);

  const retryScreen = async (tabName, path, expectedText) => {
    data.failNextPath = path;
    await page.getByRole('tab', { name: tabName }).click();
    const alert = page.locator('#view [role="alert"]');
    await expect(alert).toContainText('403: تعذر تحميل الشاشة');
    await expect(alert.getByRole('button', { name: 'إعادة المحاولة' })).toBeVisible();
    await alert.getByRole('button', { name: 'إعادة المحاولة' }).click();
    await expect(page.locator('#view [role="alert"]')).toHaveCount(0);
    await expect(page.locator('#view')).toContainText(expectedText);
  };

  await retryScreen('الاستقبال', '/check-ins', 'لا توجد حركات حضور لهذا الفرع اليوم');
  await retryScreen('الأعضاء', '/members', 'عضو تجريبي');
  await retryScreen('العملاء المحتملون', '/leads', 'لا يوجد عملاء محتملون مسجلون بعد');
  await retryScreen('الصندوق والمدفوعات', '/payments', 'الصندوق');
  await retryScreen('الفواتير', '/invoices', 'INV-KRT1-000001');
  await retryScreen('سجل التدقيق', '/audit-logs', 'MEMBER_UPDATED');
  await retryScreen('التقارير', '/reports/summary', 'حسب الفرع');
  await retryScreen('الإدارة', '/branches', 'الفروع');
});
