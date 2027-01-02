'use strict';

const { test, expect } = require('@playwright/test');

const branches = [
  { id: 'branch-1', code: 'KRT1', name: 'الخرطوم', isActive: true },
  { id: 'branch-2', code: 'OMD1', name: 'أم درمان', isActive: true },
];

// The server's code defaults for the settings permissions (owner decision 2026-12-16): the owner holds both,
// a branch manager opens settings. Tests that list permissions by hand get them the way the server would.
const SETTINGS_DEFAULTS = { OWNER: ['settings.view', 'branding.manage'], BRANCH_MANAGER: ['settings.view'] };
function withSettingsDefaults(user) {
  const extra = [...new Set((user.roles ?? []).flatMap((role) => SETTINGS_DEFAULTS[role] ?? []))];
  if (extra.length === 0) return user;
  const add = (list) => [...new Set([...(list ?? []), ...extra])];
  return {
    ...user,
    permissions: add(user.permissions),
    ...(Array.isArray(user.branchPermissions)
      ? { branchPermissions: user.branchPermissions.map((grant) => ({ ...grant, permissions: add(grant.permissions) })) }
      : {}),
  };
}

function brandingStore(initial = {}) {
  return { identity: null, accentMode: null, updatedAt: null, puts: [], saves: 0, delayGetMs: 0, ...initial };
}

// The notification centre's server state: the current alerts and what was marked read.
function notificationStore(items = []) {
  return { items, reads: [], gets: 0 };
}

// NOTIF-HUB-01: like the server, a reader receives a kind of alert when they can open one of its screens (the role
// defaults follow the screens). The bell shows only for a reader who receives at least one kind.
const ALERT_SCREENS = { subscriptions: 'subscription.expiring.manage', leads: 'lead.manage', cash: 'cash.session', whatsapp: 'whatsapp.account.manage', attendance: 'hr.attendance.read', leaves: 'hr.leaves.read', followups: 'member.followup.manage', stock: 'stock.read' };

async function mockApi(page, givenUser, { branding = brandingStore(), notifications = notificationStore() } = {}) {
  const user = withSettingsDefaults(givenUser);
  const permitted = (permission) => (user.permissions ?? []).includes(permission)
    || (user.branchPermissions ?? []).some((grant) => grant.permissions.includes(permission));
  await page.route(/^https?:\/\/[^/]+\/notifications(\/[a-z-]+)?$/, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === 'POST' && path === '/notifications/read') notifications.reads.push(...request.postDataJSON().keys);
    if (request.method() === 'POST' && path === '/notifications/read-all') notifications.reads.push(...notifications.items.map((item) => item.key));
    if (request.method() === 'GET') notifications.gets += 1;
    const items = notifications.items.map((item) => ({ ...item, read: notifications.reads.includes(item.key) }));
    const receiving = Object.entries(ALERT_SCREENS).filter(([, screen]) => permitted(screen)).map(([kind]) => kind);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items, unreadCount: items.filter((item) => !item.read).length, truncated: false, receiving }) });
  });
  await page.route('**/settings/branding', async (route) => {
    const request = route.request();
    if (request.method() === 'GET' && branding.delayGetMs > 0) await new Promise((resolve) => globalThis.setTimeout(resolve, branding.delayGetMs));
    if (request.method() === 'PUT') {
      if (!permitted('branding.manage')) return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ message: 'Forbidden' }) });
      const body = request.postDataJSON();
      branding.puts.push(body);
      // Like the server: a save based on an older read is refused and writes nothing.
      if (body.expectedUpdatedAt !== undefined && body.expectedUpdatedAt !== branding.updatedAt) {
        return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ message: 'changed elsewhere' }) });
      }
      branding.identity = body.primaryColor
        ? { name: body.clubName ?? '', logo: body.logo ?? null, primary: body.primaryColor, secondary: body.secondaryColor }
        : null;
      branding.accentMode = body.accentMode ?? null;
      branding.saves += 1;
      branding.updatedAt = new Date(Date.UTC(2026, 11, 16, 0, 0, branding.saves)).toISOString();
    }
    const { identity, accentMode, updatedAt } = branding;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ identity, accentMode, updatedAt }) });
  });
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
  await page.route('**/dashboard-customization/access', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ enabled: false, source: 'DEFAULT' }),
  }));
  await page.route('**/dashboard-customization/settings', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      roles: ['OWNER', 'BRANCH_MANAGER', 'RECEPTIONIST', 'ACCOUNTANT', 'TRAINER', 'KIOSK'].map((role) => ({ role, enabled: false })),
      staffOverrides: [],
    }),
  }));
  await page.route('**/check-ins**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 50 }),
  }));
}

async function login(page) {
  await page.goto('/admin/');
  await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible();
  await page.getByLabel('رقم الهاتف أو اسم المستخدم').fill('+249900000000');
  await page.getByLabel('كلمة المرور').fill('test-password');
  await page.getByRole('button', { name: 'دخول إلى النظام' }).click();
}

// Settings open on "brand and identity", which holds the colour style and the sidebar options.
async function openAppearanceSettings(page) {
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الإدارة والإعدادات', exact: true }).click();
  await expect(page.getByRole('group', { name: 'اختيار نمط الألوان' })).toBeVisible();
}

// Opens one settings item (for example the staff list) from the settings menus.
async function openSettingsItem(page, group, item) {
  // The click that opened settings leaves the pointer on the sidebar, which then stays hover-expanded over
  // the start of the content, where the settings menus are. Move the pointer to the content, as a user would.
  await page.mouse.move(640, 400);
  await page.getByRole('navigation', { name: 'مجموعات الإعدادات' }).getByRole('button', { name: group, exact: true }).click();
  await page.getByRole('navigation', { name: 'عناصر الإعدادات' }).getByRole('button', { name: item, exact: true }).click();
}


test('dashboard unified search records member-number and QR check-ins through the branch-scoped API', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read', 'checkin.record', 'checkin.history.read'],
    branchPermissions: [{ branchId: null, permissions: ['member.read', 'checkin.record', 'checkin.history.read'] }],
  });
  const checkInBodies = [];
  const historyReads = [];
  await page.route('**/check-ins**', async (route) => {
    if (route.request().method() === 'GET') {
      historyReads.push(new URL(route.request().url()).searchParams.get('branchId'));
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 50 }) });
    }
    checkInBodies.push(route.request().postDataJSON());
    return route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        decisionId: 'decision-new',
        result: 'DENIED',
        reason: 'NO_VALID_SUBSCRIPTION',
        reasonText: 'لا يوجد اشتراك ساري',
        decidedAt: '2026-12-07T10:31:00.000Z',
        member: { id: '12000000-0000-4000-8000-000000000120', memberNo: 120, fullName: 'عضو تجريبي' },
        balance: null,
        balanceCurrency: null,
        subscription: null,
      }),
    });
  });
  await page.route('**/members**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/members') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 6 }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
  });
  await login(page);
  const search = page.getByRole('textbox', { name: 'ابحث عن عضو بالاسم أو الهاتف أو رقم العضوية…' });
  await expect(search).toBeVisible();
  await expect(page.getByLabel('رقم العضوية أو رمز QR')).toHaveCount(0);
  await expect(page.getByRole('textbox')).toHaveCount(1);
  await expect(page.locator('#dashboard-attendance')).toBeVisible();

  await search.fill('120');
  await search.press('Enter');
  await expect.poll(() => checkInBodies.length).toBe(1);
  expect(checkInBodies[0]).toEqual({ branchId: 'branch-1', memberNo: 120 });
  await expect(page.getByText('تم رفض الدخول')).toBeVisible();
  await expect.poll(() => historyReads.length).toBeGreaterThanOrEqual(2);

  const qrToken = 'header.payload.signature';
  await search.fill(qrToken);
  await search.press('Enter');
  await expect.poll(() => checkInBodies.length).toBe(2);
  expect(checkInBodies[1]).toEqual({ branchId: 'branch-1', qrToken });
  await expect(page.getByText('لا يوجد اشتراك ساري').last()).toBeVisible();

  await search.fill('INV-ABCDEFGH');
  await search.press('Enter');
  await expect.poll(() => checkInBodies.length).toBe(3);
  expect(checkInBodies[2]).toEqual({ branchId: 'branch-1', inviteCode: 'INV-ABCDEFGH' });
});


test('dashboard unified scanner records staff attendance for scanner-only kiosk permission', async ({ page }) => {
  await mockApi(page, {
    id: 'kiosk-staff-scan',
    fullName: 'جهاز الحضور',
    phone: '+249900000099',
    roles: ['KIOSK'],
    permissions: ['hr.attendance.scan'],
    branchPermissions: [{ branchId: 'branch-1', permissions: ['hr.attendance.scan'] }],
  });
  const scans = [];
  await page.route('**/hr/attendance/scan', async (route) => {
    scans.push({ body: route.request().postDataJSON(), idempotencyKey: route.request().headers()['idempotency-key'] });
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ employeeProfileId: 'employee-1', fullName: 'موظف تجريبي', type: 'IN', occurredAt: '2026-12-18T10:00:00.000Z', duplicate: false }),
    });
  });
  await login(page);
  await expect(page.getByRole('heading', { name: 'اختر فرع العمل' })).toBeVisible();
  await page.getByLabel('الفرع').selectOption('branch-1');
  await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();
  const scanner = page.getByRole('textbox', { name: 'امسح رمز دخول الموظف أو العضو…' });
  await expect(scanner).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(1);
  await scanner.fill('STF-a.b');
  await scanner.press('Enter');
  await expect.poll(() => scans.length).toBe(1);
  expect(scans[0].body).toEqual({ branchId: 'branch-1', code: 'STF-a.b' });
  expect(scans[0].idempotencyKey).toBeTruthy();
  await expect(page.getByText('تم تسجيل حضور الموظف')).toBeVisible();
  await expect(page.getByText('موظف تجريبي')).toBeVisible();
  await expect(page.locator('#dashboard-attendance')).toHaveCount(0);
});

test('dashboard attendance activity renders a compact timeline with outcome, method and denied reason', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['checkin.history.read'],
    branchPermissions: [{ branchId: null, permissions: ['checkin.history.read'] }],
  });
  await page.route('**/check-ins**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      items: [
        { id: 'decision-allowed-qr', decidedAt: '2026-12-18T08:20:00.000Z', result: 'ALLOWED', reason: 'OK', reasonText: 'مسموح', method: 'QR', member: { memberNo: 120, fullName: 'عضو رمز سريع' } },
        { id: 'decision-denied-manual', decidedAt: '2026-12-18T09:10:00.000Z', result: 'DENIED', reason: 'SUBSCRIPTION_EXPIRED', reasonText: 'الاشتراك منتهي', method: 'MANUAL', member: { memberNo: 121, fullName: 'عضو اشتراك منتهي' } },
        { id: 'decision-invite', decidedAt: '2026-12-18T09:30:00.000Z', result: 'ALLOWED', reason: 'OK', reasonText: 'مسموح', method: 'INVITE', member: null, guestName: 'ضيف تجريبي' },
      ],
      total: 3,
      page: 1,
      pageSize: 50,
    }),
  }));
  await login(page);
  const timeline = page.getByTestId('attendance-timeline');
  await expect(timeline).toBeVisible();
  await expect(timeline.locator('li')).toHaveCount(3);
  await expect(timeline.getByText('عضو رمز سريع')).toBeVisible();
  await expect(timeline.getByText('عضو اشتراك منتهي')).toBeVisible();
  await expect(timeline.getByText('ضيف تجريبي')).toBeVisible();
  await expect(timeline.getByText('مرفوض')).toBeVisible();
  await expect(timeline.getByText('مسموح').first()).toBeVisible();
  await expect(timeline.getByText('رمز QR')).toBeVisible();
  await expect(timeline.getByText('تسجيل يدوي')).toBeVisible();
  await expect(timeline.getByText('دعوة')).toBeVisible();
  await expect(timeline.getByText('الاشتراك منتهي')).toBeVisible();
  await expect(timeline.locator('table')).toHaveCount(0);
  await expect(page.locator('#dashboard-attendance')).toHaveCSS('direction', 'rtl');
});

test('late reception history from a previous owner branch cannot replace the new branch', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['checkin.record', 'checkin.history.read'],
    branchPermissions: [{ branchId: null, permissions: ['checkin.record', 'checkin.history.read'] }],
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
  await expect(page.locator('#dashboard-attendance')).toBeVisible();
  await expect(page.getByLabel('رقم العضوية أو رمز QR')).toHaveCount(0);
  await expect.poll(() => branchRequests, { timeout: 5000 }).toContain('branch-1');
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
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الاستقبال والحضور' })).toHaveCount(0);
  await expect(page.locator('#dashboard-attendance')).toHaveCount(0);
  await expect(page.getByLabel('رقم العضوية أو رمز QR')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'ابحث عن عضو بالاسم أو الهاتف أو رقم العضوية…' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'تغيير الفرع' })).toHaveCount(0);
});

test('admin-v2 serves external assets under the strict same-origin CSP', async ({ page }) => {
  const violations = [];
  page.on('console', (message) => {
    if (message.type() === 'error') violations.push(message.text());
  });
  await page.goto('/admin/');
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

  const sidebar = page.locator('aside');
  await expect(sidebar).not.toBeInViewport();
  const rtlMenuTrigger = page.getByRole('button', { name: 'فتح القائمة' });
  await expect(rtlMenuTrigger.locator('svg.lucide-menu')).toBeVisible();
  const rtlMenuBox = await rtlMenuTrigger.boundingBox();
  expect(rtlMenuBox.x + rtlMenuBox.width).toBeGreaterThan(350);
  await rtlMenuTrigger.click();
  await expect(sidebar).toBeInViewport({ ratio: 1 });
  // The drawer has no X button; it closes by tapping outside it or with Escape.
  await expect(sidebar.getByRole('button', { name: 'إغلاق القائمة' })).toHaveCount(0);
  await page.locator('button.fixed.inset-0').click({ position: { x: 20, y: 420 } });
  await expect(sidebar).not.toBeInViewport();
  await page.getByRole('button', { name: 'فتح القائمة' }).click();
  await expect(sidebar).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(sidebar).not.toBeInViewport();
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
  await page.emulateMedia({ reducedMotion: 'reduce' });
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


test('members workspace uses branch-scoped list, profile and statement APIs', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read', 'member.write', 'member.finance.read'],
    branchPermissions: [{ branchId: null, permissions: ['member.read', 'member.write', 'member.finance.read'] }],
  });
  const listQueries = [];
  await page.route('**/members**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === '/members' && route.request().method() === 'GET') {
      listQueries.push(Object.fromEntries(url.searchParams.entries()));
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [{ id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111', status: 'ACTIVE', homeBranchId: 'branch-1', homeBranch: { code: 'KRT1', name: 'الخرطوم' } }],
          total: 1,
          page: Number(url.searchParams.get('page') || 1),
          pageSize: Number(url.searchParams.get('pageSize') || 50),
        }),
      });
    }
    if (path === '/members/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103' && route.request().method() === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111',
          gender: 'MALE', birthDate: '1995-05-10', emergencyContactName: null, emergencyContactPhone: null,
          status: 'ACTIVE', notes: null, homeBranchId: 'branch-1',
          homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
          balance: '1250.50', balanceCurrency: 'SDG', subscriptions: [],
          createdAt: '2026-01-01T00:00:00.000Z',
        }),
      });
    }
    if (path === '/members/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103/statement') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ branchId: 'branch-1', postedAt: '2026-01-02T10:00:00.000Z', sourceType: 'PAYMENT', sourceId: 'payment-1', memo: 'دفعة اشتراك', charge: '0.00', credit: '500.00', balance: '-500.00', currency: 'SDG' }]),
      });
    }
    return route.fulfill({ status: 404, body: '' });
  });

  await login(page);
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الأعضاء' })).toBeVisible();
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الأعضاء' }).click();
  await expect(page.getByRole('heading', { name: 'الأعضاء' })).toBeVisible();
  await expect.poll(() => listQueries.length).toBeGreaterThan(0);
  expect(listQueries[0]).toMatchObject({ branchId: 'branch-1', page: '1', pageSize: '50' });

  await page.getByRole('button', { name: 'أحمد علي' }).click();
  await expect(page.getByRole('heading', { name: 'أحمد علي' })).toBeVisible();
  await expect(page.getByText('1,250.50 SDG')).toBeVisible();
  await page.getByRole('button', { name: 'كشف الحساب' }).click();
  await expect(page.getByText('دفعة اشتراك')).toBeVisible();
  await expect(page.getByRole('cell', { name: '500.00 SDG', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: '-500.00 SDG', exact: true })).toBeVisible();
  const statementRow = page.getByRole('row').filter({ hasText: 'دفعة اشتراك' });
  await expect(statementRow.getByRole('cell')).toHaveCount(5);
  await expect(page.locator('td').filter({ hasText: /[٠-٩]/ })).toHaveCount(0);
});

test('members creation is permission-gated and submits the selected home branch', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read', 'member.write'],
    branchPermissions: [{ branchId: null, permissions: ['member.read', 'member.write'] }],
  });
  let createdBody = null;
  let created = false;
  await page.route('**/members**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === '/members' && request.method() === 'POST') {
      createdBody = request.postDataJSON();
      created = true;
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ id: '2a4d6f80-1357-4b9c-8d20-2468ace01357', memberNo: 1002, fullName: 'سارة محمد', phone: '+249922222222', status: 'ACTIVE', homeBranchId: 'branch-1', homeBranch: { code: 'KRT1', name: 'الخرطوم' } }),
      });
    }
    if (url.pathname === '/members' && request.method() === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 50 }),
      });
    }
    if (url.pathname === '/members/2a4d6f80-1357-4b9c-8d20-2468ace01357') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: '2a4d6f80-1357-4b9c-8d20-2468ace01357', memberNo: 1002, fullName: 'سارة محمد', phone: '+249922222222',
          gender: null, birthDate: null, emergencyContactName: null, emergencyContactPhone: null,
          status: 'ACTIVE', notes: null, homeBranchId: 'branch-1',
          homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
          balance: '0.00', balanceCurrency: 'SDG', subscriptions: [], createdAt: '2026-12-07T00:00:00.000Z',
        }),
      });
    }
    return route.fulfill({ status: 404, body: '' });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الأعضاء' }).click();
  await page.getByRole('button', { name: 'تسجيل سريع' }).click();
  await page.getByLabel('الاسم *').fill('سارة محمد');
  await page.getByLabel('الهاتف *').fill('+249922222222');
  await page.getByRole('button', { name: 'حفظ' }).click();
  await expect.poll(() => created).toBe(true);
  expect(createdBody).toMatchObject({ fullName: 'سارة محمد', phone: '+249922222222', homeBranchId: 'branch-1' });
  await expect(page.getByRole('heading', { name: 'سارة محمد' })).toBeVisible();
});

test('members read-only role cannot create, edit or transfer member records', async ({ page }) => {
  await mockApi(page, {
    id: 'accountant-1',
    fullName: 'محاسب',
    phone: '+249933333333',
    roles: ['ACCOUNTANT'],
    permissions: ['member.read'],
    branchPermissions: [{ branchId: 'branch-1', permissions: ['member.read'] }],
  });
  await page.route('**/members**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/members') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        items: [{ id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111', status: 'ACTIVE', homeBranchId: 'branch-1', homeBranch: { code: 'KRT1', name: 'الخرطوم' } }],
        total: 1, page: 1, pageSize: 50,
      }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111',
      gender: null, birthDate: null, emergencyContactName: null, emergencyContactPhone: null,
      status: 'ACTIVE', notes: null, homeBranchId: 'branch-1',
      homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
      balance: '0.00', balanceCurrency: 'SDG', subscriptions: [], createdAt: '2026-01-01T00:00:00.000Z',
    }) });
  });
  await login(page);
  await expect(page.getByRole('heading', { name: 'اختر فرع العمل' })).toBeVisible();
  await page.getByLabel('الفرع').selectOption('branch-1');
  await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الأعضاء' }).click();
  await expect(page.getByRole('button', { name: 'إضافة عضو' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'تسجيل سريع' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'إضافة عضو' })).toHaveCount(0);
  await page.getByRole('button', { name: 'أحمد علي' }).click();
  await expect(page.getByRole('button', { name: 'تعديل البيانات' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'نقل إلى فرع آخر' })).toHaveCount(0);
  await expect(page.getByText('بيع اشتراك / تجديد')).toHaveCount(0);
});


test('React member profile sells, freezes, unfreezes and cancels subscriptions through existing APIs', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read', 'subscription.sell', 'subscription.freeze', 'subscription.cancel', 'discount.apply'],
    branchPermissions: [{ branchId: null, permissions: ['member.read', 'subscription.sell', 'subscription.freeze', 'subscription.cancel', 'discount.apply'] }],
  });

  let subscriptionState = 'ACTIVE';
  let saleCreated = false;
  const calls = [];
  await page.route('**/members**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === '/members' && request.method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        items: [{ id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111', status: 'ACTIVE', homeBranchId: 'branch-1', homeBranch: { code: 'KRT1', name: 'الخرطوم' } }],
        total: 1, page: 1, pageSize: 50,
      }) });
    }
    if (url.pathname === '/members/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111',
        gender: null, birthDate: null, emergencyContactName: null, emergencyContactPhone: null,
        status: 'ACTIVE', notes: null, homeBranchId: 'branch-1',
        homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
        balance: '0.00', balanceCurrency: 'SDG',
        subscriptions: [
          { id: 'sub-1', planName: 'اشتراك شهري', startDate: '2026-12-01', endDate: '2026-12-30', state: subscriptionState, price: '1000.00', currency: 'SDG', access: 'HOME_BRANCH', remainingSessions: null },
          ...(saleCreated ? [{ id: 'sub-new', planName: 'اشتراك شهري', startDate: '2026-12-31', endDate: '2027-01-29', state: 'UPCOMING', price: '900.00', currency: 'SDG', access: 'HOME_BRANCH', remainingSessions: null }] : []),
        ],
        createdAt: '2026-01-01T00:00:00.000Z',
      }) });
    }
    return route.fulfill({ status: 404, body: '' });
  });

  await page.route('**/plans**', async (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify([{
      id: 'plan-1', name: 'اشتراك شهري', durationDays: 30, sessions: null,
      isActive: true, priceAtBranch: { branchId: 'branch-1', price: '1000.00', currency: 'SDG' },
    }]),
  }));

  await page.route('**/subscriptions**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    calls.push({ method: request.method(), path, body: request.postDataJSON(), key: request.headers()['idempotency-key'] });
    if (path === '/subscriptions' && request.method() === 'POST') {
      saleCreated = true;
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({
        id: 'sub-new', memberId: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', planId: 'plan-1', soldAtBranchId: 'branch-1',
        startDate: '2026-12-31', endDate: '2027-01-29', state: 'UPCOMING',
        listPrice: '1000.00', price: '1000.00', currency: 'SDG', access: 'HOME_BRANCH',
        allowedBranchIds: ['branch-1'], remainingSessions: null, frozenDaysUsed: 0, maxFreezeDays: 30,
        balance: '1000.00', balanceCurrency: 'SDG',
      }) });
    }
    if (path === '/subscriptions/sub-1/freeze') {
      subscriptionState = 'FROZEN';
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'sub-1', state: 'FROZEN' }) });
    }
    if (path === '/subscriptions/sub-1/unfreeze') {
      subscriptionState = 'ACTIVE';
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'sub-1', state: 'ACTIVE' }) });
    }
    if (path === '/subscriptions/sale-quote') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        renewal: false, returning: false, daysSinceLastEnd: null, returningDays: 0, listPrice: '1000.00', returningPrice: null, currency: 'SDG',
      }) });
    }
    if (path === '/subscriptions/sub-1/cancel-quote') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        creditMode: 'FULL', credit: '1000.00', fee: '0.00', currency: 'SDG', remainingDays: 30, reasonMode: 'REQUIRED',
        reasons: ['طلب العضو'], refundNow: false, breaks: [], canOverride: true,
      }) });
    }
    if (path === '/subscriptions/sub-1/cancel') {
      subscriptionState = 'CANCELLED';
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'sub-1', state: 'CANCELLED', credit: '1000.00', fee: '0.00', refund: null }) });
    }
    return route.fulfill({ status: 404, body: '' });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الأعضاء' }).click();
  await page.getByRole('button', { name: 'أحمد علي' }).click();
  await expect(page.getByRole('heading', { name: 'أحمد علي' })).toBeVisible();

  await expect(page.getByLabel('الخطة')).toBeVisible();
  await page.getByLabel('الخطة').selectOption('plan-1');
  await page.getByLabel('سعر البيع بعد الخصم (اختياري)').fill('900.00');
  await page.getByRole('button', { name: 'تأكيد البيع' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'تم تسجيل الاشتراك' })).toBeVisible();
  await expect(page.getByTestId('subscription-card-sub-1')).toBeVisible();
  await expect(page.getByTestId('subscription-card-sub-new')).toBeVisible();
  // Exactly one subscriptions section with exactly the two server-returned cards (no stale duplicate panel).
  await expect(page.locator('section[aria-labelledby="member-subscriptions-heading"]')).toHaveCount(1);
  await expect(page.locator('[data-testid^="subscription-card-"]')).toHaveCount(2);
  expect(calls.filter((call) => call.path === '/subscriptions' && call.method === 'POST')).toHaveLength(1);
  const sale = calls.find((call) => call.path === '/subscriptions' && call.method === 'POST');
  expect(sale.body).toEqual({ memberId: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', planId: 'plan-1', branchId: 'branch-1', price: '900.00' });
  expect(sale.key).toMatch(/^[A-Za-z0-9_-]{8,100}$/);

  await page.getByRole('button', { name: 'تجميد الاشتراك' }).click();
  await page.getByLabel('سبب التجميد (اختياري)').fill('إصابة مؤقتة');
  await page.getByRole('button', { name: 'تأكيد التجميد' }).click();
  await expect(page.getByText('مجمّد')).toBeVisible();
  expect(calls.find((call) => call.path.endsWith('/freeze')).body).toEqual({ reason: 'إصابة مؤقتة' });

  await page.getByRole('button', { name: 'فك التجميد' }).click();
  await expect(page.getByTestId('subscription-card-sub-1').getByText('نشط')).toBeVisible();
  expect(calls.some((call) => call.path.endsWith('/unfreeze'))).toBe(true);

  await page.getByTestId('subscription-card-sub-1').getByRole('button', { name: 'إلغاء الاشتراك' }).click();
  await page.getByLabel('سبب الإلغاء (مطلوب)').fill('طلب العضو');
  await page.getByRole('button', { name: 'تأكيد الإلغاء' }).click();
  await expect(page.getByText('ملغي')).toBeVisible();
  expect(calls.find((call) => call.path.endsWith('/cancel')).body).toEqual({ reason: 'طلب العضو' });
});

test('React subscription actions are hidden without their individual permissions', async ({ page }) => {
  await mockApi(page, {
    id: 'staff-1',
    fullName: 'موظف استقبال',
    phone: '+249911111111',
    roles: ['RECEPTIONIST'],
    permissions: ['member.read', 'subscription.sell'],
    branchPermissions: [{ branchId: 'branch-1', permissions: ['member.read', 'subscription.sell'] }],
  });
  await page.route('**/members**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/members') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        items: [{ id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111', status: 'ACTIVE', homeBranchId: 'branch-1', homeBranch: { code: 'KRT1', name: 'الخرطوم' } }],
        total: 1, page: 1, pageSize: 50,
      }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111',
      gender: null, birthDate: null, emergencyContactName: null, emergencyContactPhone: null,
      status: 'ACTIVE', notes: null, homeBranchId: 'branch-1',
      homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
      balance: '0.00', balanceCurrency: 'SDG',
      subscriptions: [{ id: 'sub-1', planName: 'اشتراك شهري', startDate: '2026-12-01', endDate: '2026-12-30', state: 'ACTIVE', price: '1000.00', currency: 'SDG', access: 'HOME_BRANCH', remainingSessions: null }],
      createdAt: '2026-01-01T00:00:00.000Z',
    }) });
  });
  await page.route('**/plans**', async (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await login(page);
  await page.getByLabel('الفرع').selectOption('branch-1');
  await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الأعضاء' }).click();
  await page.getByRole('button', { name: 'أحمد علي' }).click();
  await expect(page.getByText('بيع اشتراك / تجديد')).toBeVisible();
  await expect(page.getByLabel('سعر البيع بعد الخصم (اختياري)')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'تجميد الاشتراك' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'إلغاء الاشتراك' })).toHaveCount(0);
});



test('React subscription action retries a failed profile refresh without repeating the committed mutation', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'], permissions: ['member.read', 'subscription.freeze'],
    branchPermissions: [{ branchId: null, permissions: ['member.read', 'subscription.freeze'] }],
  });
  let detailReads = 0;
  let freezePosts = 0;
  let subscriptionState = 'ACTIVE';
  await page.route('**/members**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/members') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        items: [{ id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111', status: 'ACTIVE', homeBranchId: 'branch-1', homeBranch: { code: 'KRT1', name: 'الخرطوم' } }],
        total: 1, page: 1, pageSize: 50,
      }) });
    }
    if (url.pathname === '/members/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103') {
      detailReads += 1;
      if (detailReads === 2) return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'temporary profile read failure' }) });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111',
        gender: null, birthDate: null, emergencyContactName: null, emergencyContactPhone: null,
        status: 'ACTIVE', notes: null, homeBranchId: 'branch-1',
        homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
        balance: '0.00', balanceCurrency: 'SDG',
        subscriptions: [{ id: 'sub-1', planName: 'اشتراك شهري', startDate: '2026-12-01', endDate: '2026-12-30', state: subscriptionState, price: '1000.00', currency: 'SDG', access: 'HOME_BRANCH', remainingSessions: null }],
        createdAt: '2026-01-01T00:00:00.000Z',
      }) });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route('**/subscriptions/sub-1/freeze', async (route) => {
    freezePosts += 1;
    subscriptionState = 'FROZEN';
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'sub-1', state: 'FROZEN' }) });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الأعضاء' }).click();
  await page.getByRole('button', { name: 'أحمد علي' }).click();
  await page.getByRole('button', { name: 'تجميد الاشتراك' }).click();
  await page.getByRole('button', { name: 'تأكيد التجميد' }).click();

  await expect(page.getByText(/تم تنفيذ الإجراء، لكن تعذر تحديث ملف العضو/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'إعادة تحديث ملف العضو' })).toBeVisible();
  expect(freezePosts).toBe(1);
  await expect(page.getByRole('button', { name: 'تجميد الاشتراك' })).toBeDisabled();

  await page.getByRole('button', { name: 'إعادة تحديث ملف العضو' }).click();
  await expect(page.getByTestId('subscription-card-sub-1').getByText('مجمّد')).toBeVisible();
  expect(freezePosts).toBe(1);
});

test('React subscription sale retries a failed profile refresh without posting a second sale', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'], permissions: ['member.read', 'subscription.sell'],
    branchPermissions: [{ branchId: null, permissions: ['member.read', 'subscription.sell'] }],
  });
  let detailReads = 0;
  let salePosts = 0;
  await page.route('**/members**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/members') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        items: [{ id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111', status: 'ACTIVE', homeBranchId: 'branch-1', homeBranch: { code: 'KRT1', name: 'الخرطوم' } }],
        total: 1, page: 1, pageSize: 50,
      }) });
    }
    if (url.pathname === '/members/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103') {
      detailReads += 1;
      if (detailReads === 2) return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'temporary profile read failure' }) });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111',
        gender: null, birthDate: null, emergencyContactName: null, emergencyContactPhone: null,
        status: 'ACTIVE', notes: null, homeBranchId: 'branch-1',
        homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
        balance: '1000.00', balanceCurrency: 'SDG',
        subscriptions: salePosts ? [{ id: 'sub-new', planName: 'اشتراك شهري', startDate: '2026-12-08', endDate: '2027-01-06', state: 'ACTIVE', price: '1000.00', currency: 'SDG', access: 'HOME_BRANCH', remainingSessions: null }] : [],
        createdAt: '2026-01-01T00:00:00.000Z',
      }) });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route('**/plans**', async (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify([{ id: 'plan-1', name: 'اشتراك شهري', durationDays: 30, sessions: null, isActive: true, priceAtBranch: { branchId: 'branch-1', price: '1000.00', currency: 'SDG' } }]),
  }));
  await page.route('**/subscriptions', async (route) => {
    salePosts += 1;
    return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({
      id: 'sub-new', memberId: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', planId: 'plan-1', soldAtBranchId: 'branch-1',
      startDate: '2026-12-08', endDate: '2027-01-06', state: 'ACTIVE',
      listPrice: '1000.00', price: '1000.00', currency: 'SDG', access: 'HOME_BRANCH',
      allowedBranchIds: ['branch-1'], remainingSessions: null, frozenDaysUsed: 0, maxFreezeDays: 30,
      balance: '1000.00', balanceCurrency: 'SDG',
    }) });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الأعضاء' }).click();
  await page.getByRole('button', { name: 'أحمد علي' }).click();
  await page.getByLabel('الخطة').selectOption('plan-1');
  await page.getByRole('button', { name: 'تأكيد البيع' }).click();
  await expect(page.getByText(/تم تسجيل البيع، لكن تعذر تحديث ملف العضو/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'إعادة تحديث ملف العضو' })).toBeVisible();
  expect(salePosts).toBe(1);

  await page.getByRole('button', { name: 'إعادة تحديث ملف العضو' }).click();
  await expect(page.locator('section[aria-labelledby="member-subscriptions-heading"] article').filter({ hasText: 'اشتراك شهري' })).toHaveCount(1);
  expect(salePosts).toBe(1);
});


test('React member profile collects payment, opens receipt details and refunds with idempotency', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read', 'payment.collect', 'payment.refund'],
    branchPermissions: [{ branchId: null, permissions: ['member.read', 'payment.collect', 'payment.refund'] }],
  });
  const calls = [];
  let refundMade = false;
  await page.route('**/members**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/members') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        items: [{ id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111', status: 'ACTIVE', homeBranchId: 'branch-1', homeBranch: { code: 'KRT1', name: 'الخرطوم' } }],
        total: 1, page: 1, pageSize: 50,
      }) });
    }
    if (url.pathname === '/members/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111',
        gender: null, birthDate: null, emergencyContactName: null, emergencyContactPhone: null,
        status: 'ACTIVE', notes: null, homeBranchId: 'branch-1',
        homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
        balance: refundMade ? '0.00' : '500.00', balanceCurrency: 'SDG',
        subscriptions: [{ id: 'sub-1', planName: 'اشتراك شهري', startDate: '2026-12-01', endDate: '2026-12-30', state: 'ACTIVE', price: '1000.00', currency: 'SDG', access: 'HOME_BRANCH', remainingSessions: null }],
        createdAt: '2026-01-01T00:00:00.000Z',
      }) });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route('**/payments**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    calls.push({ method: request.method(), path, body: request.postDataJSON(), key: request.headers()['idempotency-key'] });
    if (path === '/payments' && request.method() === 'GET') {
      const items = [{
        id: 'payment-1', kind: 'PAYMENT', receiptNo: 'RCP-KRT1-000001', memberId: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103',
        subscriptionId: null, branchId: 'branch-1', amount: '500.00', currency: 'SDG',
        method: 'BANK_TRANSFER', reference: 'TRX-01', note: null, paidAt: '2026-12-07T10:00:00.000Z',
      }, ...(refundMade ? [{
        id: 'refund-1', kind: 'REFUND', receiptNo: 'RCP-KRT1-000002', memberId: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103',
        subscriptionId: null, branchId: 'branch-1', amount: '500.00', currency: 'SDG',
        method: 'BANK_TRANSFER', reference: null, note: 'استرداد تجريبي', paidAt: '2026-12-07T11:00:00.000Z',
      }] : [])];
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items, total: items.length, page: 1, pageSize: 20 }) });
    }
    if (path === '/payments' && request.method() === 'POST') {
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({
        id: 'payment-1', kind: 'PAYMENT', receiptNo: 'RCP-KRT1-000001', memberId: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103',
        subscriptionId: null, branchId: 'branch-1', amount: '500.00', currency: 'SDG',
        method: 'BANK_TRANSFER', reference: 'TRX-01', note: null, paidAt: '2026-12-07T10:00:00.000Z',
        allocations: [], unallocatedAmount: '500.00', memberBalance: '500.00', memberBalanceCurrency: 'SDG',
      }) });
    }
    if (path === '/payments/payment-1' && request.method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        id: 'payment-1', kind: 'PAYMENT', receiptNo: 'RCP-KRT1-000001', memberId: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103',
        subscriptionId: null, branchId: 'branch-1', amount: '500.00', currency: 'SDG',
        method: 'BANK_TRANSFER', reference: 'TRX-01', note: null, paidAt: '2026-12-07T10:00:00.000Z',
        unallocatedAmount: '500.00', unallocatedCurrency: 'SDG', refunds: [], allocations: [],
      }) });
    }
    if (path === '/payments/payment-1/refund' && request.method() === 'POST') {
      refundMade = true;
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({
        id: 'refund-1', kind: 'REFUND', receiptNo: 'RCP-KRT1-000002', memberId: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103',
        subscriptionId: null, branchId: 'branch-1', amount: '500.00', currency: 'SDG',
        method: 'BANK_TRANSFER', reference: null, note: 'استرداد تجريبي', paidAt: '2026-12-07T11:00:00.000Z',
        memberBalance: '0.00', memberBalanceCurrency: 'SDG',
      }) });
    }
    return route.fulfill({ status: 404, body: '' });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الأعضاء' }).click();
  await page.getByRole('button', { name: 'أحمد علي' }).click();
  await page.getByRole('heading', { name: 'المدفوعات والتحصيل' }).waitFor();
  await page.getByLabel('المبلغ (SDG)').fill('500.00');
  await page.getByLabel('طريقة الدفع').selectOption('BANK_TRANSFER');
  await page.getByLabel('رقم المرجع (اختياري)').fill('TRX-01');
  await page.getByRole('button', { name: 'تأكيد استلام الدفعة' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'تم تسجيل الدفعة بنجاح' })).toBeVisible();
  const collectCall = calls.find((call) => call.path === '/payments' && call.method === 'POST');
  expect(collectCall.body).toEqual({ memberId: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', branchId: 'branch-1', amount: '500.00', method: 'BANK_TRANSFER', reference: 'TRX-01' });
  expect(collectCall.key).toMatch(/^[A-Za-z0-9_-]{8,100}$/);

  await page.getByRole('button', { name: 'تفاصيل' }).first().click();
  const details = page.getByTestId('payment-detail-panel');
  await expect(details.getByText('RCP-KRT1-000001')).toBeVisible();
  await details.getByRole('button', { name: 'استرداد دفعة' }).click();
  await page.getByLabel('سبب الاسترداد (مطلوب)').fill('استرداد تجريبي');
  await page.getByRole('button', { name: 'تأكيد الاسترداد' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'تم تسجيل الاسترداد بنجاح' })).toBeVisible();
  const refundCall = calls.find((call) => call.path.endsWith('/refund'));
  expect(refundCall.body).toEqual({ reason: 'استرداد تجريبي' });
  expect(refundCall.key).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
  await expect(page.getByText('RCP-KRT1-000002')).toBeVisible();
});

test('React member payment controls respect collect and refund permissions independently', async ({ page }) => {
  await mockApi(page, {
    id: 'staff-1', fullName: 'موظف استقبال', phone: '+249911111111',
    roles: ['RECEPTIONIST'], permissions: ['member.read', 'payment.collect'],
    branchPermissions: [{ branchId: 'branch-1', permissions: ['member.read', 'payment.collect'] }],
  });
  await page.route('**/members**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/members') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      items: [{ id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111', status: 'ACTIVE', homeBranchId: 'branch-1', homeBranch: { code: 'KRT1', name: 'الخرطوم' } }],
      total: 1, page: 1, pageSize: 50,
    }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111',
      gender: null, birthDate: null, emergencyContactName: null, emergencyContactPhone: null,
      status: 'ACTIVE', notes: null, homeBranchId: 'branch-1',
      homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
      balance: '0.00', balanceCurrency: 'SDG', subscriptions: [], createdAt: '2026-01-01T00:00:00.000Z',
    }) });
  });
  await page.route('**/payments**', async (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 20 }),
  }));
  await login(page);
  await page.getByLabel('الفرع').selectOption('branch-1');
  await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الأعضاء' }).click();
  await page.getByRole('button', { name: 'أحمد علي' }).click();
  await expect(page.getByRole('button', { name: 'تأكيد استلام الدفعة' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'استرداد دفعة' })).toHaveCount(0);
  await expect(page.getByLabel('الفاتورة المستحقة (اختياري)')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'تأكيد فتح الوردية' })).toHaveCount(0);
});


test('React member profile opens a cash session and collects idempotent payments with subscription or invoice allocation', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read', 'payment.collect', 'invoice.read', 'cash.session'],
    branchPermissions: [{ branchId: null, permissions: ['member.read', 'payment.collect', 'invoice.read', 'cash.session'] }],
  });

  let cashSessionOpen = false;
  let paymentCount = 0;
  const paymentCalls = [];
  const history = [];
  await page.route('**/members**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/members') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        items: [{ id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111', status: 'ACTIVE', homeBranchId: 'branch-1', homeBranch: { code: 'KRT1', name: 'الخرطوم' } }],
        total: 1, page: 1, pageSize: 50,
      }) });
    }
    if (url.pathname === '/members/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111',
        gender: null, birthDate: null, emergencyContactName: null, emergencyContactPhone: null,
        status: 'ACTIVE', notes: null, homeBranchId: 'branch-1',
        homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
        balance: '1000.00', balanceCurrency: 'SDG',
        subscriptions: [
          { id: 'sub-1', planName: 'اشتراك شهري', startDate: '2026-12-01', endDate: '2026-12-30', state: 'ACTIVE', price: '1000.00', currency: 'SDG', access: 'HOME_BRANCH', remainingSessions: null },
          { id: 'sub-usd', planName: 'خطة دولارية', startDate: '2026-12-01', endDate: '2026-12-30', state: 'ACTIVE', price: '100.00', currency: 'USD', access: 'HOME_BRANCH', remainingSessions: null },
        ],
        createdAt: '2026-01-01T00:00:00.000Z',
      }) });
    }
    return route.fulfill({ status: 404, body: '' });
  });

  await page.route('**/invoices**', async (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({
      total: 2, page: 1, pageSize: 50,
      items: [
        { id: 'invoice-1', invoiceNo: 'INV-KRT1-000001', status: 'ISSUED', currency: 'SDG', outstanding: '1000.00', isSettled: false },
        { id: 'invoice-usd', invoiceNo: 'INV-KRT1-000002', status: 'ISSUED', currency: 'USD', outstanding: '100.00', isSettled: false },
      ],
    }),
  }));

  await page.route('**/cash-sessions**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/cash-sessions/open' && route.request().method() === 'POST') {
      cashSessionOpen = true;
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id: 'cash-1', branchId: 'branch-1', isOpen: true, openingFloat: '100.00', openedById: 'owner-1', openedAt: '2026-12-08T00:00:00.000Z', expectedCash: null, countedCash: null, difference: null, closedById: null, closedAt: null, closingNote: null }) });
    }
    if (path === '/cash-sessions' && route.request().method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        total: cashSessionOpen ? 1 : 0, page: 1, pageSize: 5,
        items: cashSessionOpen ? [{ id: 'cash-1', isOpen: true }] : [],
      }) });
    }
    return route.fulfill({ status: 404, body: '' });
  });

  await page.route('**/payments**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/payments' && request.method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ total: history.length, page: 1, pageSize: 10, items: history }) });
    }
    if (path === '/payments' && request.method() === 'POST') {
      const body = request.postDataJSON();
      paymentCount += 1;
      paymentCalls.push({ body, key: request.headers()['idempotency-key'] });
      const receiptNo = `RCP-KRT1-${String(paymentCount).padStart(6, '0')}`;
      history.unshift({ id: `payment-${paymentCount}`, kind: 'PAYMENT', receiptNo, amount: body.amount, currency: 'SDG', method: body.method, paidAt: '2026-12-08T00:00:00.000Z' });
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({
        id: `payment-${paymentCount}`, kind: 'PAYMENT', receiptNo, memberId: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103',
        subscriptionId: body.subscriptionId ?? null, branchId: 'branch-1', cashSessionId: body.method === 'CASH' ? 'cash-1' : null,
        refundOfId: null, amount: body.amount, currency: 'SDG', method: body.method,
        reference: body.reference ?? null, note: body.note ?? null, receivedById: 'owner-1',
        paidAt: '2026-12-08T00:00:00.000Z',
        allocations: [{ id: `allocation-${paymentCount}`, invoiceId: body.invoiceId ?? 'invoice-1', amount: body.amount }],
        unallocatedAmount: '0.00', memberBalance: '0.00', memberBalanceCurrency: 'SDG',
      }) });
    }
    return route.fulfill({ status: 404, body: '' });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الأعضاء' }).click();
  await page.getByRole('button', { name: 'أحمد علي' }).click();

  await expect(page.getByText('يلزم فتح وردية نقدية في هذا الفرع قبل استلام النقد.')).toBeVisible();
  await page.getByLabel('رصيد بداية الوردية').fill('100.00');
  await page.getByRole('button', { name: 'تأكيد فتح الوردية' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'الوردية النقدية مفتوحة.' })).toBeVisible();

  const subscriptionSelect = page.getByLabel('ربط باشتراك (اختياري)');
  await expect(subscriptionSelect.locator('option')).toHaveCount(2);
  await subscriptionSelect.selectOption('sub-1');
  await page.getByLabel('المبلغ').fill('500.00');
  await page.getByRole('button', { name: 'تأكيد استلام الدفعة' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'RCP-KRT1-000001' })).toBeVisible();
  expect(paymentCalls[0].body).toEqual({ memberId: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', branchId: 'branch-1', amount: '500.00', method: 'CASH', subscriptionId: 'sub-1' });
  expect(paymentCalls[0].key).toMatch(/^[A-Za-z0-9_-]{8,100}$/);

  await page.getByLabel('طريقة الدفع').selectOption('CARD');
  const invoiceSelect = page.getByLabel('الفاتورة المستحقة (اختياري)');
  await expect(invoiceSelect.locator('option')).toHaveCount(2);
  await invoiceSelect.selectOption('invoice-1');
  await page.getByLabel('المبلغ').fill('250.00');
  await page.getByRole('button', { name: 'تأكيد استلام الدفعة' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'RCP-KRT1-000002' })).toBeVisible();
  expect(paymentCalls[1].body).toEqual({ memberId: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', branchId: 'branch-1', amount: '250.00', method: 'CARD', invoiceId: 'invoice-1' });
  expect(paymentCalls[1].key).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
  expect(paymentCalls[1].key).not.toBe(paymentCalls[0].key);
  await expect(page.locator('tbody').getByText('RCP-KRT1-000001')).toBeVisible();
  await expect(page.locator('tbody').getByText('RCP-KRT1-000002')).toBeVisible();
  await expect(page.locator('section[aria-labelledby="member-subscriptions-heading"]')).toHaveCount(1);
  await expect(page.locator('section[aria-labelledby="member-payments-heading"]')).toHaveCount(1);
});

test('React payment refresh failure retries data refresh without posting a second payment', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'], permissions: ['member.read', 'payment.collect'],
    branchPermissions: [{ branchId: null, permissions: ['member.read', 'payment.collect'] }],
  });
  let detailReads = 0;
  let paymentPosts = 0;
  const history = [];
  await page.route('**/members**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/members') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        items: [{ id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111', status: 'ACTIVE', homeBranchId: 'branch-1', homeBranch: { code: 'KRT1', name: 'الخرطوم' } }],
        total: 1, page: 1, pageSize: 50,
      }) });
    }
    if (url.pathname === '/members/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103') {
      detailReads += 1;
      if (detailReads === 2) return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'temporary member profile failure' }) });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111',
        gender: null, birthDate: null, emergencyContactName: null, emergencyContactPhone: null,
        status: 'ACTIVE', notes: null, homeBranchId: 'branch-1',
        homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
        balance: '0.00', balanceCurrency: 'SDG', subscriptions: [],
        createdAt: '2026-01-01T00:00:00.000Z',
      }) });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route('**/payments**', async (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ total: history.length, page: 1, pageSize: 10, items: history }) });
    }
    paymentPosts += 1;
    const body = request.postDataJSON();
    history.unshift({ id: 'payment-1', kind: 'PAYMENT', receiptNo: 'RCP-KRT1-000009', amount: body.amount, currency: 'SDG', method: body.method, paidAt: '2026-12-08T00:00:00.000Z' });
    return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({
      id: 'payment-1', kind: 'PAYMENT', receiptNo: 'RCP-KRT1-000009', amount: body.amount, currency: 'SDG', method: body.method,
      allocations: [], unallocatedAmount: body.amount, memberBalance: body.amount, memberBalanceCurrency: 'SDG',
    }) });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الأعضاء' }).click();
  await page.getByRole('button', { name: 'أحمد علي' }).click();
  await page.getByLabel('طريقة الدفع').selectOption('CARD');
  await page.getByLabel('المبلغ').fill('100.00');
  await page.getByRole('button', { name: 'تأكيد استلام الدفعة' }).click();
  await expect(page.getByText(/تم تسجيل الدفعة، لكن تعذر تحديث بيانات العضو والمدفوعات/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'إعادة تحديث البيانات' })).toBeVisible();
  expect(paymentPosts).toBe(1);

  await page.getByRole('button', { name: 'إعادة تحديث البيانات' }).click();
  await expect(page.locator('tbody').getByText('RCP-KRT1-000009')).toBeVisible();
  expect(paymentPosts).toBe(1);
});



test('React member profile edits a member and reloads the updated server profile', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'], permissions: ['member.read', 'member.write'],
    branchPermissions: [{ branchId: null, permissions: ['member.read', 'member.write'] }],
  });
  let member = {
    id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111',
    gender: null, birthDate: null, emergencyContactName: null, emergencyContactPhone: null,
    status: 'ACTIVE', notes: null, homeBranchId: 'branch-1',
    homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
    balance: '0.00', balanceCurrency: 'SDG', subscriptions: [], createdAt: '2026-01-01T00:00:00.000Z',
  };
  let patchBody = null;
  await page.route('**/members**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === '/members' && request.method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        items: [{ id: member.id, memberNo: member.memberNo, fullName: member.fullName, phone: member.phone, status: member.status, homeBranchId: member.homeBranchId, homeBranch: { code: member.homeBranch.code, name: member.homeBranch.name } }],
        total: 1, page: 1, pageSize: 50,
      }) });
    }
    if (url.pathname === '/members/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103' && request.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(member) });
    if (url.pathname === '/members/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103' && request.method() === 'PATCH') {
      patchBody = request.postDataJSON();
      member = { ...member, ...patchBody };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(member) });
    }
    return route.fulfill({ status: 404, body: '' });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الأعضاء' }).click();
  await page.getByRole('button', { name: 'أحمد علي' }).click();
  await page.getByRole('button', { name: 'تعديل البيانات' }).click();
  await page.getByLabel('الاسم *').fill('أحمد محمد');
  await page.getByLabel('الهاتف *').fill('+249922222222');
  await page.getByRole('button', { name: 'حفظ' }).click();

  await expect(page.getByRole('heading', { name: 'أحمد محمد' })).toBeVisible();
  expect(patchBody).toMatchObject({ fullName: 'أحمد محمد', phone: '+249922222222', status: 'ACTIVE' });
  await expect(page.getByRole('paragraph').filter({ hasText: '+249922222222' })).toBeVisible();
});

test('React member profile transfers a member to another branch and refreshes the profile', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'], permissions: ['member.read', 'member.write'],
    branchPermissions: [{ branchId: null, permissions: ['member.read', 'member.write'] }],
  });
  let member = {
    id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111',
    gender: null, birthDate: null, emergencyContactName: null, emergencyContactPhone: null,
    status: 'ACTIVE', notes: null, homeBranchId: 'branch-1',
    homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
    balance: '0.00', balanceCurrency: 'SDG', subscriptions: [], createdAt: '2026-01-01T00:00:00.000Z',
  };
  let transferBody = null;
  await page.route('**/members**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === '/members' && request.method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        items: [{ id: member.id, memberNo: member.memberNo, fullName: member.fullName, phone: member.phone, status: member.status, homeBranchId: member.homeBranchId, homeBranch: { code: member.homeBranch.code, name: member.homeBranch.name } }],
        total: 1, page: 1, pageSize: 50,
      }) });
    }
    if (url.pathname === '/members/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103' && request.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(member) });
    if (url.pathname === '/members/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103/transfer' && request.method() === 'POST') {
      transferBody = request.postDataJSON();
      member = { ...member, homeBranchId: 'branch-2', homeBranch: { code: 'OMD1', name: 'أم درمان', currency: 'SDG' } };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(member) });
    }
    return route.fulfill({ status: 404, body: '' });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الأعضاء' }).click();
  await page.getByRole('button', { name: 'أحمد علي' }).click();
  await page.getByRole('button', { name: 'نقل إلى فرع آخر' }).click();
  await page.getByLabel('الفرع المستهدف').selectOption('branch-2');
  await page.getByRole('button', { name: 'تأكيد النقل' }).click();

  await expect(page.getByLabel('الفرع المستهدف')).toHaveCount(0);
  expect(transferBody).toEqual({ homeBranchId: 'branch-2' });
  await expect(page.getByRole('paragraph').filter({ hasText: 'أم درمان' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'أحمد علي' })).toBeVisible();
});

test('React member creation displays duplicate-phone conflict without a false success', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'], permissions: ['member.read', 'member.write'],
    branchPermissions: [{ branchId: null, permissions: ['member.read', 'member.write'] }],
  });
  let createCalls = 0;
  await page.route('**/members**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === '/members' && request.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 50 }) });
    if (url.pathname === '/members' && request.method() === 'POST') {
      createCalls += 1;
      return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ message: 'A member with this phone already exists' }) });
    }
    return route.fulfill({ status: 404, body: '' });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الأعضاء' }).click();
  await page.getByRole('button', { name: 'تسجيل سريع' }).click();
  await page.getByLabel('الاسم *').fill('اسم مكرر');
  await page.getByLabel('الهاتف *').fill('+249912345678');
  await page.getByRole('button', { name: 'حفظ' }).click();

  await expect(page.getByRole('alert')).toContainText('A member with this phone already exists');
  await expect(page.getByRole('heading', { name: 'تسجيل عضو جديد' })).toBeVisible();
  await expect(page.getByText(/تم إنشاء العضو|تم تسجيل العضو/)).toHaveCount(0);
  expect(createCalls).toBe(1);
});

test('React subscription sale excludes plans without a price in the active branch', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'], permissions: ['member.read', 'subscription.sell'],
    branchPermissions: [{ branchId: null, permissions: ['member.read', 'subscription.sell'] }],
  });
  let saleBody = null;
  await page.route('**/members**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === '/members' && request.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      items: [{ id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111', status: 'ACTIVE', homeBranchId: 'branch-1', homeBranch: { code: 'KRT1', name: 'الخرطوم' } }],
      total: 1, page: 1, pageSize: 50,
    }) });
    if (url.pathname === '/members/8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103' && request.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111',
      gender: null, birthDate: null, emergencyContactName: null, emergencyContactPhone: null,
      status: 'ACTIVE', notes: null, homeBranchId: 'branch-1',
      homeBranch: { code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
      balance: '0.00', balanceCurrency: 'SDG', subscriptions: [], createdAt: '2026-01-01T00:00:00.000Z',
    }) });
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route('**/plans**', async (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify([
      { id: 'plan-priced', name: 'شهري بسعر الفرع', durationDays: 30, sessions: null, isActive: true, priceAtBranch: { branchId: 'branch-1', price: '1000.00', currency: 'SDG' } },
      { id: 'plan-unpriced', name: 'خطة بلا سعر فرعي', durationDays: 30, sessions: null, isActive: true, priceAtBranch: null },
    ]),
  }));
  await page.route('**/subscriptions', async (route) => {
    saleBody = route.request().postDataJSON();
    return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({
      id: 'sub-new', memberId: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', planId: 'plan-priced', soldAtBranchId: 'branch-1',
      startDate: '2026-12-08', endDate: '2027-01-06', state: 'ACTIVE',
      listPrice: '1000.00', price: '1000.00', currency: 'SDG', access: 'HOME_BRANCH',
      allowedBranchIds: ['branch-1'], remainingSessions: null, frozenDaysUsed: 0, maxFreezeDays: 30,
      balance: '1000.00', balanceCurrency: 'SDG',
    }) });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الأعضاء' }).click();
  await page.getByRole('button', { name: 'أحمد علي' }).click();
  const planSelect = page.getByLabel('الخطة');
  await expect(planSelect.locator('option')).toHaveCount(2);
  await expect(planSelect.locator('option').filter({ hasText: 'خطة بلا سعر فرعي' })).toHaveCount(0);
  await expect(planSelect.locator('option').filter({ hasText: 'شهري بسعر الفرع' })).toHaveCount(1);
  await planSelect.selectOption('plan-priced');
  await page.getByRole('button', { name: 'تأكيد البيع' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'تم تسجيل الاشتراك' })).toBeVisible();
  expect(saleBody).toEqual({ memberId: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', planId: 'plan-priced', branchId: 'branch-1' });
});

test('React leads workspace creates enquiries, records follow-ups and converts with scoped permissions', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'], permissions: ['lead.manage', 'member.write'],
    branchPermissions: [{ branchId: null, permissions: ['lead.manage', 'member.write'] }],
  });
  let lead = {
    id: 'lead-1', fullName: 'سارة محمد', phone: '+249911122233',
    source: 'Instagram', status: 'NEW', nextFollowUpAt: null,
  };
  const requests = [];
  await page.route('**/leads**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    requests.push({ method: request.method(), path: url.pathname, query: url.searchParams.toString(), body: request.postDataJSON() });
    if (url.pathname === '/leads' && request.method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        items: [lead], total: 1, page: Number(url.searchParams.get('page') || 1), pageSize: 50,
      }) });
    }
    if (url.pathname === '/leads' && request.method() === 'POST') {
      const body = request.postDataJSON();
      lead = { ...lead, fullName: body.fullName, phone: body.phone, source: body.source, nextFollowUpAt: body.nextFollowUpAt ?? null };
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(lead) });
    }
    if (url.pathname === '/leads/lead-1/follow-ups' && request.method() === 'POST') {
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id: 'follow-up-1', note: request.postDataJSON().note }) });
    }
    if (url.pathname === '/leads/lead-1/convert' && request.method() === 'POST') {
      lead = { ...lead, status: 'CONVERTED' };
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1201 }) });
    }
    return route.fulfill({ status: 404, body: '' });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'العملاء المحتملون' }).click();
  await expect(page.getByText('سارة محمد')).toBeVisible();
  await page.getByRole('button', { name: 'مستحقة المتابعة' }).click();
  await expect.poll(() => requests.some((item) => item.path === '/leads' && item.query.includes('due=true'))).toBe(true);

  await page.getByLabel('الاسم').fill('سارة محمد');
  await page.getByLabel('الهاتف').fill('+249911122233');
  await page.getByLabel('المصدر').fill('Instagram');
  await page.getByRole('button', { name: 'حفظ الاستفسار' }).click();
  await expect(page.getByRole('status')).toContainText('تم تسجيل الاستفسار بنجاح');
  expect(requests.find((item) => item.method === 'POST' && item.path === '/leads').body).toMatchObject({
    fullName: 'سارة محمد', phone: '+249911122233', source: 'Instagram', branchId: 'branch-1',
  });

  await page.getByRole('button', { name: 'تسجيل متابعة' }).click();
  const contact = page.getByRole('dialog', { name: 'تواصل مع سارة محمد' });
  await contact.getByRole('button', { name: 'حدد موعد زيارة' }).click();
  await contact.getByLabel('ملاحظة').fill('تم التواصل وتحديد موعد زيارة');
  await contact.getByRole('button', { name: 'حفظ التواصل' }).click();
  await expect(page.getByRole('status')).toContainText('تم حفظ المتابعة');
  expect(requests.find((item) => item.path === '/leads/lead-1/follow-ups').body).toEqual({ channel: 'CALL', result: 'VISIT_BOOKED', note: 'تم التواصل وتحديد موعد زيارة' });

  await page.getByRole('button', { name: 'تحويل إلى عضو' }).click();
  await expect(page.getByRole('status')).toContainText('1201');
  expect(requests.find((item) => item.path === '/leads/lead-1/convert').method).toBe('POST');
  await expect(page.getByText('أصبح عضواً')).toBeVisible();
});


test('React cash workspace opens and reconciles sessions, reviews receipts, allocates credit and refunds', async ({ page }) => {
  const permissions = ['cash.session', 'payment.collect', 'payment.refund', 'payment.allocate', 'invoice.read'];
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'], permissions,
    branchPermissions: [{ branchId: null, permissions }],
  });
  let openSession = null;
  const requests = [];
  let detail = {
    id: 'payment-1', receiptNo: 'R-1001', kind: 'PAYMENT', memberId: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103',
    amount: '1500.00', currency: 'SDG', method: 'CASH', unallocatedAmount: '500.00',
    unallocatedCurrency: 'SDG', member: { memberNo: 1001, fullName: 'أحمد علي' },
    branch: { name: 'الخرطوم' }, allocations: [], refunds: [],
  };
  await page.route('**/cash-sessions**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    requests.push({ method: request.method(), path: url.pathname, query: url.searchParams.toString(), body: request.postDataJSON() });
    if (request.method() === 'GET') {
      const rows = url.searchParams.get('open') === 'true' ? (openSession?.isOpen ? [openSession] : []) : (openSession ? [openSession] : []);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: rows, total: rows.length, page: Number(url.searchParams.get('page') || 1), pageSize: 20 }) });
    }
    if (request.method() === 'POST' && url.pathname === '/cash-sessions/open') {
      openSession = { id: 'cash-1', openedAt: '2026-12-08T08:00:00.000Z', closedAt: null, isOpen: true, openingFloat: request.postDataJSON().openingFloat, expectedCash: null, countedCash: null, difference: null };
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(openSession) });
    }
    if (request.method() === 'POST' && url.pathname === '/cash-sessions/cash-1/close') {
      const body = request.postDataJSON();
      openSession = { ...openSession, isOpen: false, closedAt: '2026-12-08T09:00:00.000Z', expectedCash: '1200.00', countedCash: body.countedCash, difference: '0.00' };
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ expectedCash: '1200.00', countedCash: body.countedCash, difference: '0.00' }) });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route('**/payment-allocations/**', async (route) => {
    const url = new URL(route.request().url());
    requests.push({ method: route.request().method(), path: url.pathname, headers: route.request().headers() });
    if (route.request().method() === 'POST' && url.pathname === '/payment-allocations/allocation-1/reverse') {
      detail = { ...detail, unallocatedAmount: '500.00', allocations: [] };
      return route.fulfill({ status: 201, contentType: 'application/json', body: '{}' });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route('**/payments**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    requests.push({ method: request.method(), path: url.pathname, body: request.postDataJSON(), headers: request.headers() });
    if (request.method() === 'GET' && url.pathname === '/payments') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [{ id: 'payment-1', receiptNo: 'R-1001', paidAt: '2026-12-08T08:30:00.000Z', kind: 'PAYMENT', amount: '1500.00', currency: 'SDG', method: 'CASH', member: { memberNo: 1001, fullName: 'أحمد علي' } }], total: 1, page: 1, pageSize: 20 }) });
    }
    if (request.method() === 'GET' && url.pathname === '/payments/payment-1') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(detail) });
    }
    if (request.method() === 'POST' && url.pathname === '/payments/payment-1/allocations') {
      detail = { ...detail, unallocatedAmount: '0.00', allocations: [{ id: 'allocation-1', invoiceNo: 'INV-1', amount: '500.00', currency: 'SDG' }] };
      return route.fulfill({ status: 201, contentType: 'application/json', body: '{}' });
    }
    if (request.method() === 'POST' && url.pathname === '/payment-allocations/allocation-1/reverse') {
      detail = { ...detail, unallocatedAmount: '500.00', allocations: [] };
      return route.fulfill({ status: 201, contentType: 'application/json', body: '{}' });
    }
    if (request.method() === 'POST' && url.pathname === '/payments/payment-1/refund') {
      detail = { ...detail, refunds: [{ receiptNo: 'RF-1', amount: request.postDataJSON().amount, currency: 'SDG' }] };
      return route.fulfill({ status: 201, contentType: 'application/json', body: '{}' });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route('**/invoices**', async (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ items: [{ id: 'invoice-1', invoiceNo: 'INV-1', outstanding: '500.00', currency: 'SDG' }], total: 1, page: 1, pageSize: 100 }),
  }));

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الصندوق والمدفوعات' }).click();
  await expect(page.getByRole('heading', { name: 'الصندوق والمدفوعات' })).toBeVisible();
  await page.getByLabel(/رصيد البداية/).fill('700.00');
  await page.getByRole('button', { name: 'فتح الصندوق' }).click();
  await expect(page.getByText('الصندوق مفتوح')).toBeVisible();
  await page.getByLabel(/النقد المعدود/).fill('1200.00');
  await page.getByLabel('ملاحظة الإغلاق').fill('مطابقة نهاية الوردية');
  await page.getByRole('button', { name: 'إغلاق وجرد الصندوق' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'أُغلقت الجلسة' })).toContainText('أُغلقت الجلسة');
  expect(requests.find((item) => item.path === '/cash-sessions/cash-1/close').body).toMatchObject({ countedCash: '1200.00', note: 'مطابقة نهاية الوردية' });

  await page.getByRole('button', { name: 'تفاصيل' }).click();
  await expect(page.getByText('R-1001', { exact: false }).last()).toBeVisible();
  await page.getByRole('button', { name: 'تخصيص الدفعة' }).click();
  await expect(page.getByText('INV-1 · 500.00 SDG')).toBeVisible();
  await expect(page.getByText('تم تخصيص الدفعة.')).toBeVisible();
  expect(requests.find((item) => item.path === '/payments/payment-1/allocations').headers['idempotency-key']).toBeTruthy();
  await page.getByRole('button', { name: 'فك التخصيص' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'فك التخصيص' }).click();
  await expect(page.getByRole('button', { name: 'فك التخصيص' })).toHaveCount(0);
  await expect(page.getByText('تم فك التخصيص.')).toBeVisible();
  expect(requests.find((item) => item.path === '/payment-allocations/allocation-1/reverse').headers['idempotency-key']).toBeTruthy();

  await page.getByLabel('مبلغ الاسترداد').fill('100.00');
  await page.getByLabel('سبب الاسترداد').fill('طلب العميل');
  await page.getByRole('button', { name: 'تسجيل الاسترداد' }).click();
  await expect(page.getByText('RF-1 — 100.00 SDG')).toBeVisible();
  await expect(page.getByText('تم تسجيل الاسترداد.')).toBeVisible();
  expect(requests.find((item) => item.path === '/payments/payment-1/refund').body).toEqual({ amount: '100.00', reason: 'طلب العميل' });
});


test('React cash navigation stays hidden without cash or payment read permission', async ({ page }) => {
  await mockApi(page, {
    id: 'trainer-1', fullName: 'مدرب تجريبي', phone: '+249955555555',
    roles: ['TRAINER'], permissions: ['member.read'],
    branchPermissions: [{ branchId: 'branch-1', permissions: ['member.read'] }],
  });
  await login(page);
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الصندوق والمدفوعات' })).toHaveCount(0);
});

test('React invoices workspace lists, inspects and prints immutable issued invoices', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'], permissions: ['invoice.read'],
    branchPermissions: [{ branchId: null, permissions: ['invoice.read'] }],
  });
  const calls = [];
  await page.route('**/invoices**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    calls.push({ method: request.method(), path: url.pathname });
    if (request.method() === 'GET' && url.pathname === '/invoices') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        items: [{ id: 'invoice-1', invoiceNo: 'INV-2026-001', issueDate: '2026-12-08', total: '1200.00', outstanding: '200.00', currency: 'SDG', member: { memberNo: 1001, fullName: 'أحمد علي' } }],
        total: 1, page: Number(url.searchParams.get('page') || 1), pageSize: 50,
      }) });
    }
    if (request.method() === 'GET' && url.pathname === '/invoices/invoice-1') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        id: 'invoice-1', invoiceNo: 'INV-2026-001', issueDate: '2026-12-08', status: 'ISSUED', currency: 'SDG',
        subtotal: '1000.00', discountTotal: '0.00', taxTotal: '200.00', total: '1200.00',
        allocated: '1000.00', credited: '0.00', outstanding: '200.00',
        member: { memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111' },
        branch: { name: 'الخرطوم', code: 'KRT1' },
        lines: [{ lineNo: 1, description: 'اشتراك شهري', quantity: '1', unitPrice: '1000.00', discount: '0.00', lineTotal: '1000.00' }],
        allocations: [{ receiptNo: 'R-1001', method: 'CASH', paidAt: '2026-12-08T08:30:00.000Z', amount: '1000.00' }],
        creditNotes: [],
      }) });
    }
    return route.fulfill({ status: 404, body: '' });
  });

  await login(page);
  await page.evaluate(() => { globalThis.window.print = () => { globalThis.document.body.dataset.printCalled = 'yes'; }; });
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الفواتير' }).click();
  await expect(page.getByText('INV-2026-001')).toBeVisible();
  await expect(page.getByText('أحمد علي').first()).toBeVisible();
  await page.getByRole('button', { name: 'عرض التفاصيل' }).click();
  await expect(page.getByRole('heading', { name: 'INV-2026-001' })).toBeVisible();
  await expect(page.getByText('اشتراك شهري').first()).toBeVisible();
  await expect(page.getByText(/R-1001/)).toBeVisible();
  await expect(page.getByText(/200.00 SDG/).first()).toBeVisible();
  await page.getByRole('button', { name: 'طباعة الفاتورة' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-print-called', 'yes');
  expect(calls.every((call) => call.method === 'GET')).toBe(true);
});

test('React audit workspace filters branch-scoped immutable entries and displays safe payload details', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'], permissions: ['audit.read'],
    branchPermissions: [{ branchId: null, permissions: ['audit.read'] }],
  });
  const queries = [];
  const writes = [];
  await page.route('**/audit-logs**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    queries.push(url.searchParams.toString());
    if (request.method() !== 'GET') writes.push(request.method());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      items: [{
        id: 'audit-1', createdAt: '2026-12-08T08:30:00.000Z', action: 'MEMBER_UPDATED',
        entity: 'member', entityId: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', actorUserId: 'staff-1',
        actorRoles: ['OWNER'], requestId: 'req-1001', data: { changedFields: ['phone'], source: 'admin' },
      }],
      total: 1, page: Number(url.searchParams.get('page') || 1), pageSize: 25,
    }) });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'سجل التدقيق' }).click();
  await expect(page.getByText('MEMBER_UPDATED')).toBeVisible();
  await page.getByLabel('نوع الكيان').fill('member');
  await page.getByLabel('معرّف الكيان').fill('8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103');
  await page.getByRole('button', { name: 'بحث' }).click();
  await expect.poll(() => queries.some((query) => query.includes('entity=member') && query.includes('entityId=8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103') && query.includes('branchId=branch-1'))).toBe(true);
  await page.getByRole('button', { name: 'عرض البيانات' }).click();
  await expect(page.getByText('MEMBER_UPDATED', { exact: false }).last()).toBeVisible();
  await expect(page.locator('pre')).toContainText('"changedFields"');
  await expect(page.locator('pre')).toContainText('"phone"');
  expect(writes).toEqual([]);
  await expect(page.getByText(/لا يمكن تعديل سجلات التدقيق أو حذفها/)).toBeVisible();
});

test('React reports workspace preserves per-currency totals and loads branch-scoped operational reports', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'], permissions: ['report.view'],
    branchPermissions: [{ branchId: null, permissions: ['report.view'] }],
  });
  const queries = [];
  await page.route('**/reports/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    queries.push({ path: url.pathname, query: url.searchParams.toString(), method: request.method() });
    if (url.pathname === '/reports/monthly') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ month: '2026-12', branches: [], totalByCurrency: {} }) });
    }
    if (url.pathname === '/reports/summary') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        from: url.searchParams.get('from'), to: url.searchParams.get('to'), total: null,
        branches: [
          { branch: { id: 'branch-1', code: 'KRT1', name: 'الخرطوم', currency: 'SDG' }, revenueByCurrency: { SDG: '1000.00', EUR: '5.00' }, collectionsByCurrency: { SDG: { net: '900.00' }, EUR: { net: '4.00' } }, checkInsAllowed: 12, checkInsDenied: 2, newMembers: 3, newSubscriptions: 4 },
          { branch: { id: 'branch-2', code: 'OMD1', name: 'أم درمان', currency: 'EUR' }, revenueByCurrency: { EUR: '25.00' }, collectionsByCurrency: { EUR: { net: '20.00' } }, checkInsAllowed: 5, checkInsDenied: 1, newMembers: 1, newSubscriptions: 2 },
        ],
      }) });
    }
    if (url.pathname === '/reports/expiring') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ branch: 'KRT1', member: { id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111' }, plan: 'شهري', endDate: '2026-12-12', remainingSessions: 3 }]) });
    }
    if (url.pathname === '/reports/debtors') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ member: { memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111', homeBranch: { code: 'KRT1' } }, currency: 'USD', balance: '30.00' }]) });
    }
    if (url.pathname === '/reports/trial-balance') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([
        { branch: 'KRT1', currency: 'SDG', lines: [{ account: 'CASH', debit: '100.00', credit: '0.00' }], totalDebit: '100.00', totalCredit: '100.00', balanced: true },
        { branch: 'KRT1', currency: 'EUR', lines: [{ account: 'REVENUE', debit: '0.00', credit: '25.00' }], totalDebit: '25.00', totalCredit: '25.00', balanced: true },
      ]) });
    }
    return route.fulfill({ status: 404, body: '' });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'التقارير', exact: true }).click();
  await expect(page.getByText('تختلف عملات الفروع')).toBeVisible();
  await expect(page.getByText('1,000.00 SDG')).toBeVisible();
  await expect(page.getByText('5.00 EUR').first()).toBeVisible();
  await expect(page.getByText('30.00 USD')).toBeVisible();
  await expect(page.getByText('EUR', { exact: true }).last()).toBeVisible();
  await expect(page.getByText('أحمد علي').first()).toBeVisible();
  await page.getByLabel('من تاريخ').fill('2026-12-01');
  await page.getByLabel('إلى تاريخ').fill('2026-12-08');
  await expect.poll(() => queries.some((item) => item.path === '/reports/summary' && item.query.includes('from=2026-12-01') && item.query.includes('to=2026-12-08') && item.query.includes('branchId=branch-1'))).toBe(true);
  expect(queries.every((item) => item.method === 'GET')).toBe(true);
});

test('React member import requires a successful dry run and commits the same validated CSV', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'], permissions: ['import.run'],
    branchPermissions: [{ branchId: null, permissions: ['import.run'] }],
  });
  const requests = [];
  await page.route('**/imports/members', async (route) => {
    const body = route.request().postDataJSON();
    requests.push(body);
    if (body.dryRun && body.csv.includes('BADPHONE')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        dryRun: true, ok: false, imported: 0,
        summary: { rows: 1, withSubscription: 0, openingBalanceTotal: '0.00' },
        errors: [{ row: 1, field: 'phone', message: 'must be in international format' }],
      }) });
    }
    if (body.dryRun) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        dryRun: true, ok: true, imported: 0,
        summary: { rows: 2, withSubscription: 1, openingBalanceTotal: '1500.00' },
        errors: [],
      }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      dryRun: false, ok: true, imported: 2,
      summary: { rows: 2, withSubscription: 1, openingBalanceTotal: '1500.00' },
      errors: [],
    }) });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'استيراد الأعضاء' }).click();
  // The click leaves the pointer on the sidebar, which then stays hover-expanded over the content start
  // and covers the import buttons. Move the pointer to the content, as a user would.
  await page.mouse.move(640, 400);
  const csvInput = page.getByLabel('محتوى CSV');
  await csvInput.fill('full_name,phone\nاسم غير صالح,BADPHONE');
  await page.getByRole('button', { name: 'فحص تجريبي' }).click();
  await expect(page.getByText('أخطاء يجب إصلاحها')).toBeVisible();
  await expect(page.getByText('must be in international format')).toBeVisible();
  await expect(page.getByRole('button', { name: 'تأكيد الاستيراد' })).toBeDisabled();

  const validCsv = 'full_name,phone,plan_name,start_date,end_date,opening_balance\nأحمد علي,+249912345678,اشتراك شهري,2026-12-01,2026-12-30,1500.00\nسارة محمد,+249911122233,,,,';
  await csvInput.fill(validCsv);
  await page.getByRole('button', { name: 'فحص تجريبي' }).click();
  await expect(page.getByRole('status').first()).toContainText('الفحص ناجح');
  await expect(page.getByRole('button', { name: 'تأكيد الاستيراد' })).toBeEnabled();
  await page.getByRole('button', { name: 'تأكيد الاستيراد' }).click();
  await expect(page.getByRole('status').last()).toContainText('تم استيراد الأعضاء بنجاح');
  expect(requests.map((item) => item.dryRun)).toEqual([true, true, false]);
  expect(requests[1].csv).toBe(validCsv);
  expect(requests[2]).toEqual({ branchId: 'branch-1', dryRun: false, csv: validCsv });
});

test('React administration manages branch details, weekly hours and closure dates', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'], permissions: ['branch.manage'],
    branchPermissions: [{ branchId: null, permissions: ['branch.manage'] }],
  });
  let branch = { id: 'branch-1', code: 'KRT1', name: 'الخرطوم', currency: 'SDG', timezone: 'Africa/Khartoum', address: 'وسط الخرطوم', phone: '+249911111111', isActive: true };
  let schedule = { branchId: 'branch-1', timezone: 'Africa/Khartoum', openNow: true, weeklyHours: [{ weekday: 0, opens: '08:00', closes: '22:00' }], closures: [] };
  const calls = [];
  await page.route('**/branches**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const body = request.postDataJSON();
    calls.push({ method: request.method(), path: url.pathname, query: url.searchParams.toString(), body });
    if (request.method() === 'GET' && url.pathname === '/branches') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([branch]) });
    if (request.method() === 'GET' && url.pathname === '/branches/branch-1/schedule') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(schedule) });
    if (request.method() === 'PUT' && url.pathname === '/branches/branch-1/hours') {
      schedule = { ...schedule, weeklyHours: body.intervals };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(schedule) });
    }
    if (request.method() === 'POST' && url.pathname === '/branches/branch-1/closures') {
      schedule = { ...schedule, closures: [{ id: 'closure-1', startsOn: body.startsOn, endsOn: body.endsOn, reason: body.reason }] };
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(schedule.closures[0]) });
    }
    if (request.method() === 'DELETE' && url.pathname === '/branches/branch-1/closures/closure-1') {
      schedule = { ...schedule, closures: [] };
      return route.fulfill({ status: 204, body: '' });
    }
    if (request.method() === 'PATCH' && url.pathname === '/branches/branch-1') {
      branch = { ...branch, ...body };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(branch) });
    }
    if (request.method() === 'POST' && url.pathname === '/branches') {
      branch = { ...branch, ...body, id: 'branch-2', code: body.code, isActive: true };
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(branch) });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route('**/plans**', async (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.route(/^https?:\/\/[^/]+\/staff(\/|\?|$)/, async (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الإدارة والإعدادات' }).click();
  await openSettingsItem(page, 'عام', 'الفروع والمواقع');
  await expect(page.getByText('KRT1 — الخرطوم')).toBeVisible();
  await page.getByRole('button', { name: 'المواعيد والإغلاقات' }).click();
  await expect(page.getByText('المواعيد الأسبوعية')).toBeVisible();
  await page.getByLabel('الأحد').fill('06:00-14:00, 16:00-23:00');
  await page.getByRole('button', { name: 'حفظ' }).first().click();
  await expect.poll(() => calls.some((item) => item.method === 'PUT' && item.path === '/branches/branch-1/hours' && item.body.intervals.length === 2)).toBe(true);
  await page.getByLabel('من', { exact: true }).fill('2026-12-24');
  await page.getByLabel('إلى', { exact: true }).fill('2026-12-25');
  await page.getByLabel('السبب').fill('عطلة');
  await page.getByRole('button', { name: 'إضافة إغلاق' }).click();
  await expect(page.getByText('2026-12-24 — 2026-12-25 · عطلة')).toBeVisible();

  await page.getByRole('button', { name: 'تعديل' }).first().click();
  await page.getByLabel('اسم الفرع').fill('الخرطوم الرئيسي');
  await page.getByRole('button', { name: 'حفظ' }).first().click();
  await expect.poll(() => calls.some((item) => item.method === 'PATCH' && item.path === '/branches/branch-1' && item.body.name === 'الخرطوم الرئيسي')).toBe(true);

  await page.getByLabel('الرمز').fill('OMD2');
  await page.getByLabel('الاسم').last().fill('أم درمان الجديدة');
  await page.getByLabel('العملة (ISO)').fill('SDG');
  await page.getByRole('button', { name: 'إضافة الفرع' }).click();
  await expect.poll(() => calls.some((item) => item.method === 'POST' && item.path === '/branches' && item.body.code === 'OMD2')).toBe(true);
});

test('subscription plans workspace manages plan prices while administration manages staff', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'], permissions: ['plan.manage', 'staff.manage', 'staff.read', 'staff.create', 'staff.update', 'staff.password.reset', 'staff.status'],
    branchPermissions: [{ branchId: null, permissions: ['plan.manage', 'staff.manage', 'staff.read', 'staff.create', 'staff.update', 'staff.password.reset', 'staff.status'] }],
  });
  let plan = { id: 'plan-1', branchId: null, typeId: null, typeName: null, archivedAt: null, showInApp: false,  name: 'شهري', durationDays: 30, sessions: null, price: '1000.00', currency: 'SDG', access: 'ALL_BRANCHES', allowedBranchIds: [], maxFreezeDays: 30, isActive: true, branchPrices: [], priceAtBranch: { branchId: 'branch-1', price: '1000.00', currency: 'SDG' } };
  let staff = { id: 'staff-1', fullName: 'موظف تجريبي', phone: '+249922222222', email: null, status: 'ACTIVE', lastLoginAt: null, staffAssignments: [{ role: 'TRAINER', branchId: 'branch-1', branch: { code: 'KRT1', name: 'الخرطوم' } }] };
  const calls = [];
  await page.route('**/branches**', async (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ id: 'branch-1', code: 'KRT1', name: 'الخرطوم', currency: 'SDG', timezone: 'Africa/Khartoum', address: null, phone: null, isActive: true }]) }));
  await page.route('**/plan-types**', async (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.route('**/plans**', async (route) => {
    const request = route.request(); const url = new URL(request.url()); const body = request.postDataJSON();
    if (request.method() === 'GET' && url.pathname === '/plans/stats') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ branchId: 'branch-1', archivedCount: 0, inAppCount: 0, items: [] }) });
    calls.push({ method: request.method(), path: url.pathname, query: Object.fromEntries(url.searchParams.entries()), body });
    if (request.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([plan]) });
    if (request.method() === 'PUT' && url.pathname === '/plans/plan-1/branch-prices/branch-1') {
      plan = { ...plan, branchPrices: [{ branchId: 'branch-1', price: body.price, currency: 'SDG' }], priceAtBranch: { branchId: 'branch-1', price: body.price, currency: 'SDG' } };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(plan) });
    }
    if (request.method() === 'DELETE' && url.pathname === '/plans/plan-1/branch-prices/branch-1') {
      plan = { ...plan, branchPrices: [], priceAtBranch: { branchId: 'branch-1', price: plan.price, currency: plan.currency } };
      return route.fulfill({ status: 204, body: '' });
    }
    if (request.method() === 'PATCH' && url.pathname === '/plans/plan-1') {
      plan = { ...plan, ...body };
      // Like the server, the PATCH response is the plan view with no branch context.
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...plan, priceAtBranch: null }) });
    }
    if (request.method() === 'POST' && url.pathname === '/plans') return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ ...plan, id: 'plan-2', name: body.name }) });
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route(/^https?:\/\/[^/]+\/staff(\/|\?|$)/, async (route) => {
    const request = route.request(); const url = new URL(request.url()); const body = request.postDataJSON();
    calls.push({ method: request.method(), path: url.pathname, body });
    if (request.method() === 'GET' && url.pathname === '/staff/staff-1/notification-preferences') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [{ kind: 'subscriptions', mode: 'ROLE', hasScreen: false, fromRole: false, receives: false }] }) });
    }
    if (request.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([staff]) });
    if (request.method() === 'PATCH' && url.pathname === '/staff/staff-1') {
      staff = { ...staff, ...body };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(staff) });
    }
    if (request.method() === 'PUT' && url.pathname === '/staff/staff-1/assignments') {
      staff = { ...staff, staffAssignments: body.assignments.map((item) => ({ ...item, branch: { code: 'KRT1', name: 'الخرطوم' } })) };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(staff) });
    }
    if (request.method() === 'POST' && url.pathname === '/staff/staff-1/password') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    if (request.method() === 'POST' && url.pathname === '/staff/staff-1/disable') {
      staff = { ...staff, status: 'DISABLED' };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(staff) });
    }
    if (request.method() === 'POST' && url.pathname === '/staff') return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(staff) });
    return route.fulfill({ status: 404, body: '' });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'قائمة الباقات' }).click();
  // The unpinned sidebar overlays the page while the pointer is over it. Move into the
  // workspace so it retracts before interacting with controls near the sidebar edge.
  await page.getByRole('main').hover();
  await expect(page.locator('aside')).toHaveAttribute('data-sidebar-collapsed', 'true');
  await expect(page.getByRole('heading', { name: 'الباقات', level: 1 })).toBeVisible();
  await expect(page.getByText('شهري')).toBeVisible();

  await page.getByRole('button', { name: 'تعديل: شهري' }).click();
  await expect(page.getByRole('heading', { name: 'تعديل باقة' })).toBeVisible();
  await expect(page.getByText('تنطبق تعديلات الباقة على الاشتراكات الجديدة فقط')).toBeVisible();
  const branchPrices = page.getByRole('region', { name: 'أسعار الباقة حسب الفرع' });
  await branchPrices.getByLabel('شهري — الخرطوم').fill('1250.00');
  await branchPrices.getByRole('button', { name: 'حفظ' }).first().click();
  await expect.poll(() => calls.some((item) => item.method === 'PUT' && item.path === '/plans/plan-1/branch-prices/branch-1' && item.body.price === '1250.00')).toBe(true);
  await branchPrices.getByLabel('شهري — الخرطوم').fill('');
  await branchPrices.getByRole('button', { name: 'حفظ' }).first().click();
  await expect.poll(() => calls.some((item) => item.method === 'DELETE' && item.path === '/plans/plan-1/branch-prices/branch-1')).toBe(true);
  // The 204 response is a success: the notice shows and no error appears.
  await expect(page.getByText('أزيل السعر الخاص')).toBeVisible();
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
  await expect(branchPrices.getByLabel('شهري — الخرطوم')).toHaveValue('');

  await page.locator('input[name="name"]').fill('شهري بلس');
  await page.locator('input[name="price"]').fill('1300.00');
  await page.locator('input[name="maxFreezeDays"]').fill('20');
  await page.locator('select[name="isActive"]').selectOption('false');
  await page.locator('form').getByRole('button', { name: 'حفظ' }).click();
  await expect.poll(() => calls.some((item) => item.method === 'PATCH' && item.path === '/plans/plan-1' && item.body.isActive === false && item.body.name === 'شهري بلس')).toBe(true);
  await expect(page.getByText('تم تحديث الباقة.')).toBeVisible();

  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'إضافة باقة' }).click();
  await page.mouse.move(640, 400);
  await expect(page).toHaveURL(/#\/plans\/new$/);
  await expect(page.getByRole('heading', { name: 'إنشاء باقة' })).toBeVisible();
  await page.getByLabel('اسم الباقة').fill('باقة تجريبية');
  await page.getByRole('button', { name: '6 أشهر (180)' }).click();
  await expect(page.getByLabel('المدة بالأيام')).toHaveValue('180');
  await page.getByLabel('السعر الأساسي').fill('2500.00');
  await page.getByRole('button', { name: 'إنشاء الباقة' }).click();
  await expect.poll(() => calls.some((item) => item.method === 'POST' && item.path === '/plans' && item.body.name === 'باقة تجريبية' && item.body.durationDays === 180)).toBe(true);
  await expect(page.getByText('تم إنشاء الباقة.')).toBeVisible();
  await expect(page).toHaveURL(/#\/plans$/);
  expect(calls.find((item) => item.method === 'GET' && item.path === '/plans')?.query).toMatchObject({ branchId: 'branch-1', includeInactive: 'true' });
  await page.goto('/admin/#/plans');
  await expect(page).toHaveURL(/plans$/);
  await expect(page.getByRole('heading', { name: 'الباقات', level: 1 })).toBeVisible();

  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الإدارة والإعدادات' }).click();
  await page.getByRole('main').hover();
  await expect(page.locator('aside')).toHaveAttribute('data-sidebar-collapsed', 'true');
  await openSettingsItem(page, 'الموظفون والصلاحيات', 'الموظفون');
  await expect(page.getByRole('heading', { name: 'الموظفون والصلاحيات' })).toBeVisible();
  await expect(page.getByText('موظف تجريبي')).toBeVisible();
  await page.getByRole('button', { name: 'تعديل' }).last().click();
  const profileForm = page.locator('form').filter({ has: page.locator('input[name="fullName"]') }).first();
  await profileForm.locator('input[name="fullName"]').fill('موظف محدث');
  await profileForm.getByRole('button', { name: 'حفظ' }).click();
  await expect.poll(() => calls.some((item) => item.method === 'PATCH' && item.path === '/staff/staff-1' && item.body.fullName === 'موظف محدث')).toBe(true);
  // NOTIF-RBAC-01: the employee's alert exceptions sit on the same edit panel.
  await expect(page.getByRole('heading', { name: 'الإشعارات والتنبيهات لهذا الموظف' })).toBeVisible();
  await expect(page.getByLabel('استقبال الاشتراكات والتجديد')).toHaveValue('ROLE');
  const staffCard = page.locator('article').filter({ hasText: 'موظف محدث' });
  await staffCard.getByLabel('دور الموظف').first().selectOption('RECEPTIONIST');
  await staffCard.getByRole('button', { name: 'حفظ' }).last().click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'استبدال' }).click();
  await expect.poll(() => calls.some((item) => item.method === 'PUT' && item.path === '/staff/staff-1/assignments')).toBe(true);
  await page.getByLabel('كلمة مرور مؤقتة (12 حرفاً على الأقل)').fill('TemporaryPass123');
  await page.getByRole('button', { name: 'إعادة تعيين كلمة المرور' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'إعادة التعيين' }).click();
  await expect.poll(() => calls.some((item) => item.method === 'POST' && item.path === '/staff/staff-1/password')).toBe(true);
  await page.getByRole('button', { name: 'تعطيل' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'تعطيل' }).click();
  await expect.poll(() => calls.some((item) => item.method === 'POST' && item.path === '/staff/staff-1/disable')).toBe(true);
  const createStaffForm = page.locator('form').filter({ has: page.locator('input[name="password"]') }).last();
  await createStaffForm.locator('input[name="fullName"]').fill('موظف جديد');
  await createStaffForm.locator('input[name="phone"]').fill('+249933333333');
  await createStaffForm.locator('input[name="password"]').fill('NewTemporaryPass123');
  await createStaffForm.getByRole('button', { name: 'إنشاء حساب الموظف' }).click();
  await expect.poll(() => calls.some((item) => item.method === 'POST' && item.path === '/staff' && item.body.fullName === 'موظف جديد' && item.body.assignments[0].branchId === 'branch-1')).toBe(true);
});


test('late leads response from the previous branch cannot replace the active branch list', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'], permissions: ['lead.manage'],
    branchPermissions: [{ branchId: null, permissions: ['lead.manage'] }],
  });
  let releaseOld;
  let oldStarted;
  const oldRequestStarted = new Promise((resolve) => { oldStarted = resolve; });
  await page.route('**/leads?*', async (route) => {
    const url = new URL(route.request().url());
    const branchId = url.searchParams.get('branchId');
    const item = branchId === 'branch-1'
      ? { id: 'lead-old', fullName: 'عميل الفرع القديم', phone: '+249900000001', source: null, status: 'NEW', nextFollowUpAt: null }
      : { id: 'lead-new', fullName: 'عميل الفرع الحالي', phone: '+249900000002', source: null, status: 'NEW', nextFollowUpAt: null };
    if (branchId === 'branch-1') {
      oldStarted();
      await new Promise((resolve) => { releaseOld = resolve; });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [item], total: 1, page: 1, pageSize: 50 }) });
  });
  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'العملاء المحتملون' }).click();
  await oldRequestStarted;
  await page.getByRole('combobox', { name: 'تغيير الفرع' }).selectOption('branch-2');
  await expect(page.getByText('عميل الفرع الحالي')).toBeVisible();
  const oldDelivered = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === '/leads' && url.searchParams.get('branchId') === 'branch-1';
  });
  releaseOld();
  await oldDelivered;
  // Let React apply the late response if the stale guard were missing, then assert it was ignored.
  await page.waitForTimeout(250);
  await expect(page.getByText('عميل الفرع الحالي')).toBeVisible();
  await expect(page.getByText('عميل الفرع القديم')).toHaveCount(0);
});

test('late invoice list response from the previous branch cannot replace the active branch list', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'], permissions: ['invoice.read'],
    branchPermissions: [{ branchId: null, permissions: ['invoice.read'] }],
  });
  let releaseOld;
  let oldStarted;
  const oldRequestStarted = new Promise((resolve) => { oldStarted = resolve; });
  await page.route('**/invoices?*', async (route) => {
    const url = new URL(route.request().url());
    const branchId = url.searchParams.get('branchId');
    const item = {
      id: branchId === 'branch-1' ? 'invoice-old' : 'invoice-new',
      invoiceNo: branchId === 'branch-1' ? 'OLD-BRANCH-INV' : 'ACTIVE-BRANCH-INV',
      issueDate: '2026-12-08', total: '100.00', outstanding: '100.00', currency: 'SDG',
      member: { memberNo: 1001, fullName: branchId === 'branch-1' ? 'عضو الفرع القديم' : 'عضو الفرع الحالي' },
    };
    if (branchId === 'branch-1') {
      oldStarted();
      await new Promise((resolve) => { releaseOld = resolve; });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [item], total: 1, page: 1, pageSize: 50 }) });
  });
  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الفواتير' }).click();
  await oldRequestStarted;
  await page.getByRole('combobox', { name: 'تغيير الفرع' }).selectOption('branch-2');
  await expect(page.getByText('ACTIVE-BRANCH-INV')).toBeVisible();
  const oldDelivered = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === '/invoices' && url.searchParams.get('branchId') === 'branch-1';
  });
  releaseOld();
  await oldDelivered;
  // Let React apply the late response if the stale guard were missing, then assert it was ignored.
  await page.waitForTimeout(250);
  await expect(page.getByText('ACTIVE-BRANCH-INV')).toBeVisible();
  await expect(page.getByText('OLD-BRANCH-INV')).toHaveCount(0);
});

test('late reports response from the previous branch cannot overwrite active branch totals', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000',
    roles: ['OWNER'], permissions: ['report.view'],
    branchPermissions: [{ branchId: null, permissions: ['report.view'] }],
  });
  let releaseOld;
  let oldStarted;
  const oldRequestStarted = new Promise((resolve) => { oldStarted = resolve; });
  await page.route('**/reports/**', async (route) => {
    const url = new URL(route.request().url());
    const branchId = url.searchParams.get('branchId');
    if (url.pathname === '/reports/summary') {
      if (branchId === 'branch-1') {
        oldStarted();
        await new Promise((resolve) => { releaseOld = resolve; });
      }
      const currency = branchId === 'branch-1' ? 'SDG' : 'EUR';
      const value = branchId === 'branch-1' ? '111.00' : '222.00';
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        from: '2026-12-01', to: '2026-12-08', total: null,
        branches: [{ branch: { id: branchId, code: branchId === 'branch-1' ? 'KRT1' : 'OMD1', name: branchId === 'branch-1' ? 'الخرطوم' : 'أم درمان', currency }, revenueByCurrency: { [currency]: value }, collectionsByCurrency: { [currency]: { net: value } }, checkInsAllowed: 1, checkInsDenied: 0, newMembers: 0, newSubscriptions: 0 }],
      }) });
    }
    if (url.pathname === '/reports/monthly') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ month: '2026-12', branches: [], totalByCurrency: {} }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
  });
  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'التقارير', exact: true }).click();
  await oldRequestStarted;
  await page.getByRole('combobox', { name: 'تغيير الفرع' }).selectOption('branch-2');
  await expect(page.getByText('222.00 EUR').first()).toBeVisible();
  const oldDelivered = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === '/reports/summary' && url.searchParams.get('branchId') === 'branch-1';
  });
  releaseOld();
  await oldDelivered;
  // Let React apply the late response if the stale guard were missing, then assert it was ignored.
  await page.waitForTimeout(250);
  await expect(page.getByText('222.00 EUR').first()).toBeVisible();
  await expect(page.getByText('111.00 SDG')).toHaveCount(0);
});


const roleNavigationScenarios = [
  {
    role: 'OWNER',
    permissions: ['branch.manage', 'staff.manage', 'staff.read', 'staff.create', 'staff.update', 'staff.password.reset', 'staff.status', 'member.read', 'member.write', 'lead.manage', 'plan.manage', 'subscription.sell', 'subscription.freeze', 'subscription.cancel', 'discount.apply', 'payment.collect', 'payment.refund', 'invoice.read', 'invoice.issue', 'credit_note.issue', 'payment.allocate', 'cash.session', 'checkin.record', 'report.view', 'import.run', 'audit.read'],
    visible: ['الأعضاء', 'إضافة عضو', 'سجل الاشتراكات', 'قائمة الباقات', 'إضافة باقة', 'العملاء المحتملون', 'الصندوق والمدفوعات', 'الفواتير', 'سجل التدقيق', 'التقارير', 'استيراد الأعضاء', 'الإدارة والإعدادات'],
  },
  {
    role: 'BRANCH_MANAGER',
    permissions: ['staff.manage', 'staff.read', 'staff.create', 'staff.update', 'staff.password.reset', 'staff.status', 'member.read', 'member.write', 'lead.manage', 'subscription.sell', 'subscription.freeze', 'subscription.cancel', 'discount.apply', 'payment.collect', 'payment.refund', 'invoice.read', 'invoice.issue', 'credit_note.issue', 'payment.allocate', 'cash.session', 'checkin.record', 'report.view', 'import.run', 'audit.read'],
    visible: ['الأعضاء', 'إضافة عضو', 'سجل الاشتراكات', 'العملاء المحتملون', 'الصندوق والمدفوعات', 'الفواتير', 'سجل التدقيق', 'التقارير', 'استيراد الأعضاء', 'الإدارة والإعدادات'],
  },
  {
    role: 'RECEPTIONIST',
    permissions: ['member.read', 'member.write', 'lead.manage', 'subscription.sell', 'subscription.freeze', 'payment.collect', 'invoice.read', 'cash.session', 'checkin.record'],
    visible: ['الأعضاء', 'إضافة عضو', 'سجل الاشتراكات', 'العملاء المحتملون', 'الصندوق والمدفوعات', 'الفواتير'],
  },
  {
    role: 'ACCOUNTANT',
    permissions: ['member.read', 'payment.collect', 'payment.refund', 'invoice.read', 'invoice.issue', 'credit_note.issue', 'payment.allocate', 'cash.session', 'report.view', 'audit.read'],
    visible: ['الأعضاء', 'سجل الاشتراكات', 'الصندوق والمدفوعات', 'الفواتير', 'سجل التدقيق', 'التقارير'],
  },
  {
    role: 'TRAINER',
    permissions: ['member.read'],
    visible: ['الأعضاء', 'سجل الاشتراكات'],
  },
  {
    role: 'KIOSK',
    permissions: ['checkin.record'],
    visible: [],
  },
];

for (const scenario of roleNavigationScenarios) {
  test(`navigation is restricted to backend permissions for ${scenario.role}`, async ({ page }) => {
    await mockApi(page, {
      id: `staff-${scenario.role.toLowerCase()}`,
      fullName: 'موظف اختبار الصلاحيات',
      phone: '+249900000000',
      roles: [scenario.role],
      permissions: scenario.permissions,
      branchPermissions: [{ branchId: null, permissions: scenario.permissions }],
    });
    await login(page);
    if (scenario.role !== 'OWNER') {
      await expect(page.getByRole('heading', { name: 'اختر فرع العمل' })).toBeVisible();
      await page.getByLabel('الفرع').selectOption('branch-1');
      await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();
    }
    const navigation = page.getByRole('navigation', { name: 'التنقل الرئيسي' });
    for (const label of scenario.visible) {
      await expect(navigation.getByRole('button', { name: label, exact: true }), `${scenario.role} should see ${label}`).toBeVisible();
    }
    const allWorkspaceLabels = ['الأعضاء', 'إضافة عضو', 'سجل الاشتراكات', 'قائمة الباقات', 'إضافة باقة', 'العملاء المحتملون', 'الصندوق والمدفوعات', 'الفواتير', 'سجل التدقيق', 'التقارير', 'استيراد الأعضاء', 'الإدارة والإعدادات'];
    for (const label of allWorkspaceLabels.filter((item) => !scenario.visible.includes(item))) {
      await expect(navigation.getByRole('button', { name: label, exact: true }), `${scenario.role} must not see ${label}`).toHaveCount(0);
    }
    await expect(navigation.getByRole('button', { name: 'الاستقبال والحضور', exact: true })).toHaveCount(0);
    if (scenario.permissions.includes('member.read') || scenario.permissions.includes('checkin.record') || scenario.permissions.includes('hr.attendance.scan')) {
      await expect(page.locator('#dashboard-global-search')).toBeVisible();
    } else {
      await expect(page.locator('#dashboard-global-search')).toHaveCount(0);
    }
    await expect(page.locator('#dashboard-reception')).toHaveCount(0);
  });
}


test('branch manager sees only the administration sections granted to the role', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const permissions = ['staff.manage', 'staff.read', 'staff.create', 'staff.update', 'staff.password.reset', 'staff.status', 'member.read', 'member.write', 'lead.manage', 'subscription.sell', 'subscription.freeze', 'subscription.cancel', 'discount.apply', 'payment.collect', 'payment.refund', 'invoice.read', 'invoice.issue', 'credit_note.issue', 'payment.allocate', 'cash.session', 'checkin.record', 'report.view', 'import.run', 'audit.read'];
  const requests = [];
  await mockApi(page, {
    id: 'manager-1', fullName: 'مدير فرع تجريبي', phone: '+249900000000',
    roles: ['BRANCH_MANAGER'], permissions,
    branchPermissions: [{ branchId: null, permissions }],
  });
  await page.route('**/staff', async (route) => {
    requests.push({ method: route.request().method(), path: new URL(route.request().url()).pathname });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
  });
  await login(page);
  await expect(page.getByRole('heading', { name: 'اختر فرع العمل' })).toBeVisible();
  await page.getByLabel('الفرع').selectOption('branch-1');
  await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الإدارة والإعدادات' }).click();
  // The unpinned rail overlays the settings workspace when hovered. Keyboard activation
  // verifies that the underlying settings controls remain reachable without changing page width.
  const settingsGroups = page.getByRole('navigation', { name: 'مجموعات الإعدادات' });
  const staffGroup = settingsGroups.getByRole('button', { name: 'الموظفون والصلاحيات', exact: true });
  await staffGroup.focus();
  await staffGroup.press('Enter');
  const settingsItems = page.getByRole('navigation', { name: 'عناصر الإعدادات' });
  const staffItem = settingsItems.getByRole('button', { name: 'الموظفون', exact: true });
  await staffItem.focus();
  await staffItem.press('Enter');
  await expect(page.getByRole('heading', { name: 'الموظفون والصلاحيات' })).toBeVisible();
  await expect(page.locator('select[name="role"] option')).toHaveCount(3);
  // Role names are shown in the interface language; the values sent to the API stay the role codes.
  expect(await page.locator('select[name="role"] option').allTextContents()).toEqual(['موظف الاستقبال', 'المدرب', 'جهاز الكشك']);
  expect(await page.locator('select[name="role"] option').evaluateAll((options) => options.map((o) => o.value))).toEqual(['RECEPTIONIST', 'TRAINER', 'KIOSK']);
  await expect(page.getByRole('heading', { name: 'الفروع' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'خطط الاشتراك' })).toHaveCount(0);
  expect(requests).toEqual([{ method: 'GET', path: '/staff' }]);
  await page.goto('/admin/#/plans');
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByRole('heading', { name: 'الباقات', level: 1 })).toHaveCount(0);
  await page.goto('/admin/#/plans/new');
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByRole('heading', { name: 'إنشاء باقة' })).toHaveCount(0);
});


test('lead conversion control is hidden when member.write is absent while lead follow-up remains available', async ({ page }) => {
  const permissions = ['lead.manage'];
  const requests = [];
  await mockApi(page, {
    id: 'owner-leads-read', fullName: 'مالك بصلاحية العملاء المحتملين', phone: '+249900000000',
    roles: ['RECEPTIONIST'], permissions,
    branchPermissions: [{ branchId: null, permissions }],
  });
  await page.route('**/leads**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    requests.push({ method: request.method(), path: url.pathname });
    if (url.pathname === '/leads' && request.method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        items: [{ id: 'lead-read', fullName: 'عميل محتمل', phone: '+249911122233', source: 'Instagram', status: 'NEW', nextFollowUpAt: null }],
        total: 1, page: 1, pageSize: 50,
      }) });
    }
    if (url.pathname === '/leads/lead-read/follow-ups' && request.method() === 'POST') {
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id: 'follow-up-read', note: request.postDataJSON().note }) });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await login(page);
  await page.getByLabel('الفرع').selectOption('branch-1');
  await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'العملاء المحتملون' }).click();
  await expect(page.getByText('عميل محتمل').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'تسجيل متابعة' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'مفقود' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'تحويل إلى عضو' })).toHaveCount(0);
  await page.getByRole('button', { name: 'تسجيل متابعة' }).click();
  const contact = page.getByRole('dialog', { name: 'تواصل مع عميل محتمل' });
  await contact.getByLabel('ملاحظة').fill('تم التواصل');
  await contact.getByRole('button', { name: 'حفظ التواصل' }).click();
  await expect(page.getByRole('status')).toContainText('تم حفظ المتابعة');
  expect(requests.some((item) => item.path === '/leads/lead-read/convert')).toBe(false);
});


test('domain navigation groups collapse and reveal only permitted workspace links', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-navigation',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['report.view', 'checkin.record', 'member.read', 'lead.manage', 'cash.session', 'payment.collect', 'invoice.read', 'audit.read', 'import.run', 'branch.manage', 'plan.manage', 'staff.manage', 'staff.read', 'staff.create', 'staff.update', 'staff.password.reset', 'staff.status'],
    branchPermissions: [{ branchId: null, permissions: ['report.view', 'checkin.record', 'member.read', 'lead.manage', 'cash.session', 'payment.collect', 'invoice.read', 'audit.read', 'import.run', 'branch.manage', 'plan.manage', 'staff.manage', 'staff.read', 'staff.create', 'staff.update', 'staff.password.reset', 'staff.status'] }],
  });

  await page.route('**/reports/summary**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ from: '2026-12-09', to: '2026-12-09', branches: [], total: {
      revenueByCurrency: {}, collectionsByCurrency: {}, checkInsAllowed: 0, checkInsDenied: 0, newMembers: 0, newSubscriptions: 0,
    } }),
  }));
  await login(page);

  const clubGroup = page.getByRole('button', { name: 'إدارة النادي' });
  await expect(clubGroup).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: 'الأعضاء', exact: true })).toBeVisible();

  await clubGroup.click();
  await expect(clubGroup).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('button', { name: 'الأعضاء', exact: true })).toHaveCount(0);

  // The pointer leaves the sidebar first, as a person's would: while it is over it, the open rail covers the first card.
  await page.getByRole('main').hover();
  await page.getByRole('main').getByRole('button', { name: /إدارة الأعضاء/ }).click();
  await expect(page.getByRole('heading', { name: 'الأعضاء' })).toBeVisible();
  await expect(clubGroup).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: 'الأعضاء', exact: true })).toBeVisible();

  const financeGroup = page.getByRole('button', { name: 'الإدارة المالية' });
  await expect(financeGroup).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: 'الفواتير', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'التقارير والتحليلات' }).click();
  await expect(page.getByRole('button', { name: 'التقارير', exact: true })).toHaveCount(0);
});



test('grouped navigation labels and mobile drawer remain correct in RTL and LTR', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-navigation-locales',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read', 'report.view'],
  });
  // Match the established mobile navigation test: set the viewport before login.
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await expect(page.getByRole('heading', { name: /مرحبًا/ })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

  const sidebar = page.locator('aside');
  await expect(sidebar).not.toBeInViewport();
  const rtlMenuTrigger = page.getByRole('button', { name: 'فتح القائمة' });
  const rtlMenuBox = await rtlMenuTrigger.boundingBox();
  expect(rtlMenuBox.width).toBeGreaterThanOrEqual(44);
  expect(rtlMenuBox.height).toBeGreaterThanOrEqual(44);
  await rtlMenuTrigger.click();
  await expect(sidebar).toBeInViewport({ ratio: 1 });
  await expect(sidebar.getByRole('button', { name: 'إدارة النادي' })).toBeVisible();
  await expect(sidebar.getByRole('button', { name: 'الأعضاء', exact: true })).toBeVisible();
  await expect(sidebar.getByText('ARIMAS GYM')).toBeVisible();
  await expect(sidebar.getByRole('button', { name: 'إغلاق القائمة' })).toHaveCount(0);
  const brandName = sidebar.getByText('ARIMAS GYM');
  const brandTop = await brandName.evaluate((element) => element.getBoundingClientRect().top);
  await sidebar.hover();
  await expect.poll(() => brandName.evaluate((element) => element.getBoundingClientRect().top)).toBe(brandTop);
  await expect(sidebar.getByText('ARIMAS GYM')).toBeVisible();

  // Close the RTL drawer by tapping outside it, then verify the LTR drawer independently.
  await page.locator('button.fixed.inset-0').click({ position: { x: 20, y: 420 } });
  await expect(sidebar).not.toBeInViewport();
  await page.getByRole('button', { name: 'تغيير اللغة' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  const ltrMenuTrigger = page.getByRole('button', { name: 'Open navigation' });
  await expect(ltrMenuTrigger.locator('svg.lucide-menu')).toBeVisible();
  const ltrMenuBox = await ltrMenuTrigger.boundingBox();
  expect(ltrMenuBox.width).toBeGreaterThanOrEqual(44);
  expect(ltrMenuBox.height).toBeGreaterThanOrEqual(44);
  expect(ltrMenuBox.x).toBeLessThan(40);
  await ltrMenuTrigger.click();
  await expect(sidebar).toBeInViewport({ ratio: 1 });
  await expect(sidebar.getByRole('button', { name: 'Club management' })).toBeVisible();
  await expect(sidebar.getByRole('button', { name: 'Members', exact: true })).toBeVisible();

  await sidebar.getByRole('button', { name: 'Club management' }).click();
  await expect(sidebar.getByRole('button', { name: 'Members', exact: true })).toHaveCount(0);
  await expect(sidebar.getByRole('button', { name: 'Close navigation' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(sidebar).not.toBeInViewport();

  // The hamburger is mobile-only; desktop keeps the existing sidebar controls.
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole('button', { name: 'Open navigation' })).toBeHidden();
});

test('navigation hides empty domain groups for a kiosk role', async ({ page }) => {
  await mockApi(page, {
    id: 'kiosk-navigation',
    fullName: 'جهاز الاستقبال',
    phone: '+249922222222',
    roles: ['KIOSK'],
    permissions: ['checkin.record'],
    branchPermissions: [{ branchId: 'branch-1', permissions: ['checkin.record'] }],
  });

  await login(page);
  await expect(page.getByRole('heading', { name: 'اختر فرع العمل' })).toBeVisible();
  await page.getByLabel('الفرع').selectOption('branch-1');
  await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();

  await expect(page.getByRole('button', { name: 'التشغيل اليومي' })).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الاستقبال والحضور', exact: true })).toHaveCount(0);
  await expect(page.locator('#dashboard-global-search')).toBeVisible();
  await expect(page.locator('#dashboard-reception')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'إدارة النادي' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'الإدارة المالية' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'التقارير والتحليلات' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'إدارة النظام والرقابة' })).toHaveCount(0);
});


test('desktop navigation groups expand and collapse while tablet drawer opens and closes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockApi(page, {
    id: 'owner-desktop-tablet-navigation',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read', 'report.view'],
  });
  await login(page);

  const sidebar = page.locator('aside');
  const clubGroup = sidebar.getByRole('button', { name: 'إدارة النادي' });
  const membersLink = sidebar.getByRole('button', { name: 'الأعضاء', exact: true });

  // Desktop (>= lg): the sidebar is persistent; domain groups are the collapsible menu controls.
  await expect(sidebar).toBeInViewport({ ratio: 1 });
  // Desktop hover expansion is transient; the pin control can keep the sidebar open.
  await expect(clubGroup).toHaveAttribute('aria-expanded', 'true');
  await expect(membersLink).toBeVisible();
  await clubGroup.click();
  await expect(clubGroup).toHaveAttribute('aria-expanded', 'false');
  await expect(membersLink).toHaveCount(0);
  await clubGroup.click();
  await expect(clubGroup).toHaveAttribute('aria-expanded', 'true');
  await expect(membersLink).toBeVisible();

  // Tablet (< lg): the sidebar behaves as a drawer that closes from the backdrop or with Escape (no X button).
  await page.setViewportSize({ width: 820, height: 900 });
  await expect(sidebar).not.toBeInViewport();
  await expect(page.getByRole('button', { name: 'فتح القائمة' })).toBeVisible();
  await page.getByRole('button', { name: 'فتح القائمة' }).click();
  await expect(sidebar).toBeInViewport({ ratio: 1 });
  await page.locator('button.fixed.inset-0').click({ position: { x: 400, y: 450 } });
  await expect(sidebar).not.toBeInViewport();

  await page.getByRole('button', { name: 'فتح القائمة' }).click();
  await expect(sidebar).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(sidebar).not.toBeInViewport();
});

test('sidebar colour and side can be changed and the current page uses the ARIMAS GYM navy and white', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockApi(page, {
    id: 'owner-sidebar-appearance',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read', 'report.view'],
  });
  await login(page);

  const sidebar = page.locator('aside');
  const currentPage = sidebar.getByRole('button', { name: 'نظرة عامة' });
  const background = (locator) => locator.evaluate((element) => globalThis.getComputedStyle(element).backgroundColor);

  // Default in the liquid glass style (APPLE-01): a glass panel that floats 8px off the reading-start edge (right in Arabic);
  // the current page is a blue tint with blue words.
  await expect(sidebar).toHaveAttribute('data-sidebar-theme', 'glass');
  await expect(sidebar).toHaveAttribute('data-sidebar-side', 'start');
  await expect(currentPage).toHaveAttribute('aria-current', 'page');
  await expect.poll(() => background(currentPage)).toBe('rgba(30, 110, 244, 0.14)');
  await expect.poll(() => currentPage.evaluate((element) => globalThis.getComputedStyle(element).color)).toBe('rgb(18, 74, 168)');
  const layoutWidth = await page.evaluate(() => globalThis.document.documentElement.clientWidth);
  await expect.poll(() => sidebar.evaluate((element) => Math.round(element.getBoundingClientRect().right))).toBe(layoutWidth - 8);

  await openAppearanceSettings(page);
  // The colour options now live in Settings, which becomes the current page.
  const settingsPage = sidebar.getByRole('button', { name: 'الإدارة والإعدادات', exact: true });
  await expect(settingsPage).toHaveAttribute('aria-current', 'page');
  const colours = page.getByRole('group', { name: 'لون القائمة الجانبية' });
  const sides = page.getByRole('group', { name: 'موضع القائمة الجانبية' });

  // Dark: the current page is white with navy words.
  await colours.getByRole('button', { name: 'داكن', exact: true }).click();
  await expect(sidebar).toHaveAttribute('data-sidebar-theme', 'dark');
  await expect.poll(() => background(settingsPage)).toBe('rgb(255, 255, 255)');
  await expect.poll(() => settingsPage.evaluate((element) => globalThis.getComputedStyle(element).color)).toBe('rgb(15, 23, 42)');

  await colours.getByRole('button', { name: 'كحلي ARIMAS' }).click();
  await expect(sidebar).toHaveAttribute('data-sidebar-theme', 'navy');
  await expect.poll(() => background(sidebar)).toBe('rgb(15, 23, 42)');

  // Clear glass: see-through white with a blur behind it; the current page is a blue tint.
  await colours.getByRole('button', { name: 'زجاجي شفاف' }).click();
  await expect(sidebar).toHaveAttribute('data-sidebar-theme', 'glass');
  await expect.poll(() => background(sidebar)).toBe('rgba(255, 255, 255, 0.52)');
  await expect.poll(() => sidebar.evaluate((element) => globalThis.getComputedStyle(element).backdropFilter)).toContain('blur');
  await expect.poll(() => background(settingsPage)).toBe('rgba(30, 110, 244, 0.14)');

  // Light sidebar: the current page flips to navy with white text, still the brand pair.
  await colours.getByRole('button', { name: 'فاتح' }).click();
  await expect(sidebar).toHaveAttribute('data-sidebar-theme', 'light');
  await expect(colours.getByRole('button', { name: 'فاتح' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => background(sidebar)).toBe('rgb(255, 255, 255)');
  await expect.poll(() => background(settingsPage)).toBe('rgb(15, 23, 42)');

  // Move the sidebar to the other side; the page content moves its margin with it.
  await sides.getByRole('button', { name: 'على اليسار' }).click();
  await expect(sidebar).toHaveAttribute('data-sidebar-side', 'end');
  await expect.poll(() => sidebar.evaluate((element) => Math.round(element.getBoundingClientRect().left))).toBe(8);

  // The choices are kept for this user on this device.
  const stored = await page.evaluate(() => [
    globalThis.localStorage.getItem('arimas.sidebar-theme:owner-sidebar-appearance'),
    globalThis.localStorage.getItem('arimas.sidebar-side:owner-sidebar-appearance'),
  ]);
  expect(stored).toEqual(['light', 'end']);
});


test('administration workspace keeps a stable sidebar and supports a persistent pin preference', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockApi(page, {
    id: 'owner-sidebar-administration',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['branch.manage', 'plan.manage', 'staff.manage', 'staff.read', 'staff.create', 'staff.update', 'staff.password.reset', 'staff.status'],
  });
  await page.route('**/branches?includeInactive=true', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(branches),
  }));
  await page.route('**/plans?includeInactive=true', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: '[]',
  }));
  await page.route('**/staff', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: '[]',
  }));

  await login(page);
  const sidebar = page.locator('aside');
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' })
    .getByRole('button', { name: 'الإدارة والإعدادات', exact: true }).click();
  await openSettingsItem(page, 'الموظفون والصلاحيات', 'الموظفون');
  await expect(page.getByRole('heading', { name: 'الموظفون والصلاحيات' })).toBeVisible();
  await page.getByRole('main').hover();
  await expect(sidebar).toHaveClass(/lg:w-20/);

  await sidebar.hover();
  await expect(sidebar).toHaveClass(/lg:w-72/);
  const pin = sidebar.getByRole('button', { name: 'تثبيت القائمة الجانبية مفتوحة' });
  await expect(pin).toBeVisible();
  await pin.click();
  await page.getByRole('main').hover();
  await expect(sidebar).toHaveClass(/lg:w-72/);
  await expect(sidebar.getByRole('button', { name: 'إلغاء تثبيت القائمة الجانبية' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'الموظفون والصلاحيات' })).toBeVisible();
  await expect(page.locator('aside')).toHaveClass(/lg:w-72/);

  await page.locator('aside').hover();
  await page.locator('aside').getByRole('button', { name: 'إلغاء تثبيت القائمة الجانبية' }).click();
  await page.getByRole('main').hover();
  await expect(page.locator('aside')).toHaveClass(/lg:w-20/);
  await expect(page.getByRole('heading', { name: 'الموظفون والصلاحيات' })).toBeVisible();
});



test('subscription register is permission-gated and reads the member-owned branch register', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read', 'invoice.read'],
    branchPermissions: [{ branchId: null, permissions: ['member.read', 'invoice.read'] }],
  });

  const requests = [];
  await page.route('**/subscriptions**', async (route) => {
    const url = new URL(route.request().url());
    requests.push(Object.fromEntries(url.searchParams.entries()));
    const currentPage = Number(url.searchParams.get('page') || 1);
    const item = {
      id: `subscription-${currentPage}`,
      member: { id: '8f3b2c1d-6a74-4e92-9b15-2d7c8a4f6103', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111' },
      plan: { id: 'plan-1', name: 'الاشتراك الشهري' },
      soldAtBranchId: 'branch-2',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      status: 'ACTIVE',
      state: currentPage === 1 ? 'ACTIVE' : 'UPCOMING',
      price: '15000.00',
      currency: 'SDG',
      remainingSessions: null,
      frozenDaysUsed: 0,
      maxFreezeDays: 7,
      createdAt: '2026-12-01T08:00:00.000Z',
    };
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [item], page: currentPage, pageSize: 50, total: 51 }),
    });
  });

  await login(page);
  const navigation = page.getByRole('navigation', { name: 'التنقل الرئيسي' });
  await expect(navigation.getByRole('button', { name: 'سجل الاشتراكات' })).toBeVisible();
  await navigation.getByRole('button', { name: 'سجل الاشتراكات' }).click();
  await expect(page.getByRole('heading', { name: 'سجل الاشتراكات' })).toBeVisible();
  await expect.poll(() => requests.length).toBeGreaterThan(0);
  expect(requests[0]).toMatchObject({ branchId: 'branch-1', page: '1', pageSize: '50' });
  await expect(page.getByTestId('subscription-register-row-subscription-1')).toBeVisible();
  await expect(page.getByText('أحمد علي')).toBeVisible();
  await expect(page.getByText('الاشتراك الشهري')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'أم درمان' })).toBeVisible();
  await expect(page.getByText('15,000.00 SDG')).toBeVisible();
  await expect(page.getByText('عرض فقط — لا تُنفّذ هذه الشاشة عمليات بيع أو تعديل.')).toBeVisible();

  await page.getByLabel('ابحث بالاسم أو الهاتف أو رقم العضوية').fill('أحمد');
  await page.getByLabel('الحالة المحفوظة').selectOption('ACTIVE');
  await page.getByLabel('البداية من').fill('2026-12-01');
  await page.getByRole('button', { name: 'تطبيق البحث' }).click();
  await expect.poll(() => requests.length).toBeGreaterThan(1);
  expect(requests.at(-1)).toMatchObject({
    branchId: 'branch-1',
    page: '1',
    pageSize: '50',
    q: 'أحمد',
    status: 'ACTIVE',
    startDateFrom: '2026-12-01',
  });

  await page.getByRole('button', { name: 'التالي' }).click();
  await expect.poll(() => requests.at(-1)?.page).toBe('2');
  await expect(page.getByTestId('subscription-register-row-subscription-2').getByText('قادم', { exact: true })).toBeVisible();

  await page.goto('/admin/#/subscriptions');
  await expect(page).toHaveURL(/\/admin\/#\/subscriptions$/);
  await expect(page.getByRole('heading', { name: 'سجل الاشتراكات' })).toBeVisible();
  await expect.poll(() => requests.at(-1)?.page).toBe('2');
});

test('subscription register navigation is hidden without member.read', async ({ page }) => {
  await mockApi(page, {
    id: 'staff-1',
    fullName: 'موظف استقبال',
    phone: '+249900000001',
    roles: ['RECEPTIONIST'],
    permissions: ['checkin.record'],
    branchPermissions: [{ branchId: 'branch-1', permissions: ['checkin.record'] }],
  });
  await login(page);
  await expect(page.getByRole('heading', { name: 'اختر فرع العمل' })).toBeVisible();
  await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'سجل الاشتراكات' })).toHaveCount(0);
  await page.goto('/admin/#/subscriptions');
  await expect(page).toHaveURL(/\/admin\/#\/$/);
  await expect(page.getByRole('heading', { name: 'سجل الاشتراكات' })).toHaveCount(0);
});



test('subscription register exposes loading, retry and empty states', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-1',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read'],
    branchPermissions: [{ branchId: null, permissions: ['member.read'] }],
  });
  let requests = 0;
  let releaseFirstResponse;
  const firstResponse = new Promise((resolve) => { releaseFirstResponse = resolve; });
  await page.route('**/subscriptions**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/counter-customization/subscriptions') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          page: 'subscriptions',
          settings: {
            cards: ['total', 'active', 'upcoming', 'frozen', 'expired', 'cancelled'].map((key, sortOrder) => ({
              key, visible: true, color: 'slate', size: 'md', shape: 'rounded-2xl', sortOrder,
            })),
            period: 'all',
            dataScope: 'currentBranch',
          },
          updatedAt: null,
          canCustomize: true,
        }),
      });
    }
    if (pathname.endsWith('/subscriptions/stats')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ branchId: 'branch-1', branchIds: ['branch-1'], period: 'all', dataScope: 'currentBranch', total: 0, active: 0, upcoming: 0, frozen: 0, expired: 0, cancelled: 0 }),
      });
    }
    requests += 1;
    if (requests === 1) {
      await firstResponse;
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'الخدمة غير متاحة مؤقتًا' }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [], page: 1, pageSize: 50, total: 0 }),
    });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' })
    .getByRole('button', { name: 'سجل الاشتراكات' }).click();
  // The click leaves the pointer on the sidebar, which then stays hover-expanded over the content start
  // and can cover the retry button. Move the pointer to the content, as a user would.
  await page.mouse.move(640, 400);
  await expect(page.getByRole('status')).toContainText('جارٍ تحميل سجل الاشتراكات');
  releaseFirstResponse();
  await expect(page.getByRole('alert')).toContainText('الخدمة غير متاحة مؤقتًا');
  await page.getByRole('button', { name: 'إعادة المحاولة' }).click();
  await expect(page.getByText('لا توجد اشتراكات لهذا الفرع.')).toBeVisible();
  expect(requests).toBe(2);
});
test('workspace URLs support direct entry, browser history, and reload', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-url-navigation',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read', 'lead.manage'],
    branchPermissions: [{ branchId: null, permissions: ['member.read', 'lead.manage'] }],
  });
  await page.route('**/members**', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 50 }),
  }));
  await page.route('**/leads**', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 50 }),
  }));

  await login(page);
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' })).toBeVisible();
  await page.goto('/admin/#/members');
  await expect(page).toHaveURL(/\/admin\/#\/members$/);
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الأعضاء', exact: true })).toHaveAttribute('aria-current', 'page');

  await page.getByRole('navigation', { name: 'التنقل الرئيسي' })
    .getByRole('button', { name: 'العملاء المحتملون', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/#\/leads$/);
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'العملاء المحتملون', exact: true })).toHaveAttribute('aria-current', 'page');

  await page.goBack();
  await expect(page).toHaveURL(/\/admin\/#\/members$/);
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الأعضاء', exact: true })).toHaveAttribute('aria-current', 'page');

  await page.goForward();
  await expect(page).toHaveURL(/\/admin\/#\/leads$/);
  await page.reload();
  await expect(page).toHaveURL(/\/admin\/#\/leads$/);
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'العملاء المحتملون', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('direct workspace URLs fall back to overview when the user lacks permission', async ({ page }) => {
  await mockApi(page, {
    id: 'staff-url-navigation-restricted',
    fullName: 'موظف استقبال',
    phone: '+249900000000',
    roles: ['RECEPTIONIST'],
    permissions: ['member.read'],
    branchPermissions: [{ branchId: 'branch-1', permissions: ['member.read'] }],
  });

  await login(page);
  await page.getByLabel('الفرع').selectOption('branch-1');
  await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' })).toBeVisible();
  await page.goto('/admin/#/reports');

  await expect(page).toHaveURL(/\/admin\/#\/$/);
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'نظرة عامة' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'الموظفون والصلاحيات' })).toHaveCount(0);
  // The one permission note, small and closable.
  const notice = page.getByRole('alert').filter({ hasText: 'ليس لديك الصلاحية، راجع مدير فرعك.' });
  await expect(notice).toBeVisible();
  await notice.getByRole('button', { name: 'إغلاق' }).click();
  await expect(notice).toHaveCount(0);

  await page.goto('/admin/#/unknown-workspace');
  await expect(page).toHaveURL(/\/admin\/#\/$/);
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'نظرة عامة' })).toHaveAttribute('aria-current', 'page');
});


test('late subscription register response from a previous owner branch cannot replace the new branch', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-subscription-branch-switch',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read', 'branch.manage'],
    branchPermissions: [{ branchId: null, permissions: ['member.read', 'branch.manage'] }],
  });

  let releaseFirstResponse;
  let finishFirstResponse;
  const firstResponse = new Promise((resolve) => { releaseFirstResponse = resolve; });
  const firstFinished = new Promise((resolve) => { finishFirstResponse = resolve; });
  const requestedBranches = [];
  const registerRow = (branchId) => ({
    id: `subscription-${branchId}`,
    member: {
      id: `member-${branchId}`,
      memberNo: branchId === 'branch-1' ? 1001 : 2002,
      fullName: branchId === 'branch-1' ? 'عضو الفرع القديم' : 'عضو الفرع الجديد',
      phone: branchId === 'branch-1' ? '+249911111111' : '+249922222222',
    },
    plan: { id: 'plan-1', name: 'الاشتراك الشهري' },
    soldAtBranchId: branchId,
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    status: 'ACTIVE',
    state: 'ACTIVE',
    price: '15000.00',
    currency: 'SDG',
    remainingSessions: null,
    frozenDaysUsed: 0,
    maxFreezeDays: 7,
    createdAt: '2026-12-01T08:00:00.000Z',
  });

  await page.route('**/subscriptions**', async (route) => {
    const url = new URL(route.request().url());
    const branchId = url.searchParams.get('branchId');
    requestedBranches.push(branchId);
    if (branchId === 'branch-1') {
      await firstResponse;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [registerRow(branchId)], page: 1, pageSize: 50, total: 1 }),
      });
      finishFirstResponse();
      return;
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [registerRow(branchId)], page: 1, pageSize: 50, total: 1 }),
    });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' })
    .getByRole('button', { name: 'سجل الاشتراكات' }).click();
  await expect.poll(() => requestedBranches).toContain('branch-1');

  await page.getByRole('combobox', { name: 'تغيير الفرع' }).selectOption('branch-2');
  await expect.poll(() => requestedBranches).toContain('branch-2');
  await expect(page.getByTestId('subscription-register-row-subscription-branch-2')).toBeVisible();
  await expect(page.getByText('عضو الفرع الجديد')).toBeVisible();

  releaseFirstResponse();
  await firstFinished;
  await expect(page.getByTestId('subscription-register-row-subscription-branch-2')).toBeVisible();
  await expect(page.getByText('عضو الفرع القديم')).toHaveCount(0);
});

test('subscription register table stays inside the viewport on phone and tablet widths', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-subscription-responsive',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read'],
    branchPermissions: [{ branchId: null, permissions: ['member.read'] }],
  });
  await page.route('**/subscriptions**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      items: [{
        id: 'subscription-responsive',
        member: { id: 'c0ffee00-0000-4000-8000-000000000001', memberNo: 1001, fullName: 'أحمد علي', phone: '+249911111111' },
        plan: { id: 'plan-1', name: 'الاشتراك الشهري' },
        soldAtBranchId: 'branch-1',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        status: 'ACTIVE',
        state: 'ACTIVE',
        price: '15000.00',
        currency: 'SDG',
        remainingSessions: null,
        frozenDaysUsed: 0,
        maxFreezeDays: 7,
        createdAt: '2026-12-01T08:00:00.000Z',
      }],
      page: 1,
      pageSize: 50,
      total: 1,
    }),
  }));

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' })
    .getByRole('button', { name: 'سجل الاشتراكات' }).click();
  await expect(page.getByTestId('subscription-register-row-subscription-responsive')).toBeVisible();

  for (const width of [320, 375, 390, 430, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await page.locator('table').evaluate((table) => {
      const scroller = table.parentElement;
      return {
        overflowX: globalThis.getComputedStyle(scroller).overflowX,
        scrollerWidth: scroller.clientWidth,
        tableWidth: table.scrollWidth,
        documentWidth: globalThis.document.documentElement.scrollWidth,
        viewportWidth: globalThis.innerWidth,
      };
    });
    expect(dimensions.overflowX).toBe('auto');
    expect(dimensions.tableWidth).toBeGreaterThan(dimensions.scrollerWidth);
    expect(dimensions.documentWidth).toBeLessThanOrEqual(dimensions.viewportWidth);
  }
});


test('subscription register never renders phone and explains omitted financial fields', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-register-limited',
    fullName: 'مالك بصلاحية تشغيلية',
    phone: '+249900000010',
    roles: ['OWNER'],
    permissions: ['member.read'],
    branchPermissions: [{ branchId: null, permissions: ['member.read'] }],
  });
  await page.route('**/subscriptions**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      items: [{
        id: 'subscription-limited',
        member: { id: 'member-limited', memberNo: 1002, fullName: 'عضو دون كشف مالي' },
        plan: { id: 'plan-1', name: 'الاشتراك الشهري' },
        soldAtBranchId: 'branch-2',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        status: 'ACTIVE',
        state: 'ACTIVE',
        remainingSessions: null,
        frozenDaysUsed: 0,
        maxFreezeDays: 7,
        createdAt: '2026-12-01T08:00:00.000Z',
      }],
      page: 1,
      pageSize: 50,
      total: 1,
    }),
  }));

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' })
    .getByRole('button', { name: 'سجل الاشتراكات' }).click();
  await expect(page.getByText('عضو دون كشف مالي')).toBeVisible();
  await expect(page.getByText('غير متاح حسب الصلاحيات')).toBeVisible();
  await expect(page.getByText('+249911111111')).toHaveCount(0);
  await expect(page.getByText('15,000.00 SDG')).toHaveCount(0);
});


test('late plans response from the previous owner branch cannot replace the active branch', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-plans-branch-switch',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['plan.manage', 'branch.manage'],
    branchPermissions: [{ branchId: null, permissions: ['plan.manage', 'branch.manage'] }],
  });

  let releaseOldResponse;
  let finishOldResponse;
  const oldResponse = new Promise((resolve) => { releaseOldResponse = resolve; });
  const oldFinished = new Promise((resolve) => { finishOldResponse = resolve; });
  const requestedBranches = [];
  const planFor = (branchId) => ({
    id: `plan-${branchId}`,
    branchId,
    typeId: null, typeName: null, archivedAt: null, showInApp: false,
    name: branchId === 'branch-1' ? 'خطة الفرع القديم' : 'خطة الفرع الجديد',
    durationDays: 30,
    sessions: null,
    price: '1000.00',
    currency: 'SDG',
    access: 'HOME_BRANCH',
    allowedBranchIds: [],
    maxFreezeDays: 30,
    isActive: true,
    branchPrices: [],
    priceAtBranch: { branchId, price: '1000.00', currency: 'SDG' },
  });

  await page.route('**/plans**', async (route) => {
    const url = new URL(route.request().url());
    const branchId = url.searchParams.get('branchId');
    if (url.pathname === '/plans/stats') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ branchId, archivedCount: 0, inAppCount: 0, items: [] }) });
    requestedBranches.push(branchId);
    if (branchId === 'branch-1') {
      await oldResponse;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([planFor(branchId)]) });
      finishOldResponse();
      return;
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([planFor(branchId)]) });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' })
    .getByRole('button', { name: 'قائمة الباقات' }).click();
  await expect.poll(() => requestedBranches).toContain('branch-1');

  await page.getByRole('combobox', { name: 'تغيير الفرع' }).selectOption('branch-2');
  await expect.poll(() => requestedBranches).toContain('branch-2');
  await expect(page.getByTestId('plan-card-plan-branch-2')).toBeVisible();
  await expect(page.getByText('خطة الفرع الجديد')).toBeVisible();

  releaseOldResponse();
  await oldFinished;
  await expect(page.getByTestId('plan-card-plan-branch-2')).toBeVisible();
  await expect(page.getByText('خطة الفرع القديم')).toHaveCount(0);
});

test('plans workspace exposes retry and empty states without inventing plan records', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-plans-empty',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['plan.manage'],
    branchPermissions: [{ branchId: null, permissions: ['plan.manage'] }],
  });
  let requests = 0;
  let releaseFirstResponse;
  const firstResponse = new Promise((resolve) => { releaseFirstResponse = resolve; });
  await page.route('**/plans**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/plans/stats') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ branchId: 'branch-1', archivedCount: 0, inAppCount: 0, items: [] }) });
    requests += 1;
    if (requests === 1) {
      await firstResponse;
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'تعذر تحميل الخطط مؤقتًا' }),
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' })
    .getByRole('button', { name: 'قائمة الباقات' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'جارٍ تحميل الباقات' })).toBeVisible();
  releaseFirstResponse();
  await expect(page.getByRole('alert')).toContainText('تعذر تحميل الخطط مؤقتًا');
  await page.getByRole('button', { name: 'إعادة المحاولة' }).click();
  await expect(page.getByText('لا توجد باقات متاحة لهذا الفرع.')).toBeVisible();
  expect(requests).toBe(2);
});


test('plans workspace remains responsive and switches Arabic RTL and English LTR', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-plans-responsive',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['plan.manage'],
    branchPermissions: [{ branchId: null, permissions: ['plan.manage'] }],
  });
  await page.route('**/plans**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/plans/stats') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ branchId: 'branch-1', archivedCount: 0, inAppCount: 0, items: [] }) });
    return route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify([{
      id: 'plan-responsive', branchId: null, typeId: null, typeName: null, archivedAt: null, showInApp: false, name: 'الخطة الشهرية', durationDays: 30,
      sessions: null, price: '1000.00', currency: 'SDG', access: 'ALL_BRANCHES',
      allowedBranchIds: [], maxFreezeDays: 30, isActive: true, branchPrices: [],
      priceAtBranch: { branchId: 'branch-1', price: '1000.00', currency: 'SDG' },
    }]),
  });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' })
    .getByRole('button', { name: 'قائمة الباقات' }).click();
  await expect(page.getByRole('heading', { name: 'الباقات', level: 1 })).toBeVisible();

  for (const width of [320, 375, 390, 430, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await page.evaluate(() => ({
      documentWidth: globalThis.document.documentElement.scrollWidth,
      viewportWidth: globalThis.innerWidth,
    }));
    expect(dimensions.documentWidth).toBeLessThanOrEqual(dimensions.viewportWidth);
  }

  await page.getByRole('button', { name: 'تغيير اللغة' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('heading', { name: 'Packages', level: 1 })).toBeVisible();
});



test('late member list response from the previous owner branch cannot replace the active branch', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-members-branch-switch',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read', 'member.write'],
    branchPermissions: [{ branchId: null, permissions: ['member.read', 'member.write'] }],
  });

  let releaseOldResponse;
  let finishOldResponse;
  let oldResponseFulfilled = false;
  const oldResponse = new Promise((resolve) => { releaseOldResponse = resolve; });
  const oldResponseFinished = new Promise((resolve) => { finishOldResponse = resolve; });
  const requestedBranches = [];
  await page.route('**/members**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname !== '/members' || route.request().method() !== 'GET') {
      return route.fulfill({ status: 404, body: '' });
    }
    const branchId = url.searchParams.get('branchId');
    requestedBranches.push(branchId);
    if (branchId === 'branch-1') {
      await oldResponse;
      try {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            items: [{ id: '0ddba110-0000-4000-8000-000000000001', memberNo: 1001, fullName: 'عضو الفرع القديم', phone: '+249911111111', status: 'ACTIVE', homeBranchId: 'branch-1', homeBranch: { code: 'KRT1', name: 'الفرع الأول' } }],
            total: 1, page: 1, pageSize: 50,
          }),
        });
        oldResponseFulfilled = true;
      } finally {
        finishOldResponse();
      }
      return;
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: [{ id: 'a11ce000-0000-4000-8000-000000000001', memberNo: 2001, fullName: 'عضو الفرع الجديد', phone: '+249922222222', status: 'ACTIVE', homeBranchId: 'branch-2', homeBranch: { code: 'ATB1', name: 'الفرع الثاني' } }],
        total: 1, page: 1, pageSize: 50,
      }),
    });
  });

  await login(page);
  await page.getByRole('navigation', { name: 'التنقل الرئيسي' })
    .getByRole('button', { name: 'الأعضاء' }).click();
  await expect.poll(() => requestedBranches).toContain('branch-1');

  await page.getByRole('combobox', { name: 'تغيير الفرع' }).selectOption('branch-2');
  await expect.poll(() => requestedBranches).toContain('branch-2');
  await expect(page.getByRole('button', { name: 'عضو الفرع الجديد' })).toBeVisible();

  releaseOldResponse();
  await oldResponseFinished;
  // Allow the fulfilled response to pass through fetch/React before checking the rendered list.
  await page.waitForTimeout(150);
  expect(oldResponseFulfilled).toBe(true);
  await expect(page.getByRole('button', { name: 'عضو الفرع القديم' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'عضو الفرع الجديد' })).toBeVisible();
});

test('calm functional colours give every section its own colour within its group family', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockApi(page, {
    id: 'owner-functional-colours',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read', 'lead.manage', 'import.run', 'report.view', 'invoice.read', 'audit.read', 'product.read'],
  });
  await login(page);

  const sidebar = page.locator('aside');
  const iconColour = (name) => sidebar.getByRole('button', { name, exact: true }).locator('.nav-section-icon').evaluate((element) => globalThis.getComputedStyle(element).color);
  const sectionNames = ['الأعضاء', 'سجل الاشتراكات', 'العملاء المحتملون', 'استيراد الأعضاء', 'المنتجات', 'الفئات', 'الفواتير', 'التقارير', 'سجل التدقيق'];
  const groupDots = sidebar.locator('.sidebar-group-dot');

  // Group names carry no coloured dot in any style.
  await expect(groupDots).toHaveCount(0);

  await openAppearanceSettings(page);
  await page.getByRole('group', { name: 'اختيار نمط الألوان' }).getByRole('button', { name: 'الألوان الوظيفية الهادئة' }).click();
  await expect(page.locator('[data-accent-mode="functional"]')).toHaveCount(1);
  await expect(groupDots).toHaveCount(0);

  // On the dark sidebar every section icon has its own colour.
  // Leaving the glass style also turns the sidebar dark, so the colours are read until that change has settled.
  const coloursOnSidebar = async () => {
    const colours = [];
    for (const name of sectionNames) colours.push(await iconColour(name));
    return new Set(colours).size;
  };
  await expect(sidebar).toHaveAttribute('data-sidebar-theme', 'dark');
  await expect.poll(coloursOnSidebar).toBe(sectionNames.length);

  // On the light sidebar the colours are the palette values themselves; every section keeps its own colour.
  // Choosing a colour style closes the appearance menu, so open it again.
  const sidebarColours = page.getByRole('group', { name: 'لون القائمة الجانبية' });
  await expect(sidebarColours).toBeVisible();
  await sidebarColours.getByRole('button', { name: 'فاتح' }).click();
  await expect.poll(() => iconColour('الأعضاء')).toBe('rgb(25, 140, 132)');
  await expect.poll(() => iconColour('الفواتير')).toBe('rgb(83, 140, 45)');
  const lightColours = [];
  for (const name of sectionNames) lightColours.push(await iconColour(name));
  expect(new Set(lightColours).size).toBe(sectionNames.length);

  // The current page keeps the ARIMAS navy and white.
  await expect.poll(() => sidebar.getByRole('button', { name: 'الإدارة والإعدادات', exact: true }).locator('.nav-section-icon').evaluate((element) => globalThis.getComputedStyle(element).color)).toBe('rgb(255, 255, 255)');
});


test('liquid glass style gives frosted surfaces and iOS-style gradient icon tiles', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const branding = brandingStore();
  await mockApi(page, {
    id: 'owner-liquid-glass',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read', 'report.view', 'invoice.read'],
  }, { branding });
  await login(page);

  const sidebar = page.locator('aside');
  // Pin before measuring icon tiles: the appearance-settings navigation must not collapse the rail mid-test.
  await sidebar.getByRole('button', { name: 'تثبيت القائمة الجانبية مفتوحة' }).click();
  await page.getByRole('main').hover();
  await expect(sidebar).toHaveAttribute('data-sidebar-collapsed', 'false');
  const membersTile = sidebar.getByRole('button', { name: 'الأعضاء', exact: true }).locator('.nav-icon-tile');
  const style = (locator, property) => locator.evaluate((element, name) => globalThis.getComputedStyle(element)[name], property);

  await openAppearanceSettings(page);
  await page.getByRole('group', { name: 'اختيار نمط الألوان' }).getByRole('button', { name: 'الزجاج السائل' }).click();
  await expect(page.locator('[data-accent-mode="liquid"]')).toHaveCount(1);

  // Icon tiles: a gradient of the section colour with a white glyph.
  await expect.poll(() => style(membersTile, 'backgroundImage')).toContain('linear-gradient');
  await expect.poll(() => style(membersTile.locator('.nav-section-icon'), 'color')).toBe('rgb(255, 255, 255)');
  // Sections keep their own colours, so two tiles differ.
  const invoicesTile = sidebar.getByRole('button', { name: 'الفواتير', exact: true }).locator('.nav-icon-tile');
  expect(await style(membersTile, 'backgroundImage')).not.toBe(await style(invoicesTile, 'backgroundImage'));

  // The top bar is frosted glass over a soft colour field.
  await expect.poll(() => style(page.locator('header').first(), 'backdropFilter')).toContain('blur');
  await expect.poll(() => style(page.locator('[data-accent-mode="liquid"]'), 'backgroundImage')).toContain('radial-gradient');

  // The current page is a blue tint on the glass sidebar.
  await expect.poll(() => style(sidebar.getByRole('button', { name: 'الإدارة والإعدادات', exact: true }), 'backgroundColor')).toBe('rgba(30, 110, 244, 0.14)');

  // The choice is kept for this user on this device.
  expect(branding.accentMode).toBe('liquid');
});


test('liquid glass section icons come from one registry and can be turned to one colour', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const branding = brandingStore();
  await mockApi(page, {
    id: 'owner-liquid-icons',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read', 'report.view', 'invoice.read'],
  }, { branding });
  await login(page);

  const sidebar = page.locator('aside');
  // Keep the sidebar expanded while comparing icon tile dimensions across the colour toggle.
  await sidebar.getByRole('button', { name: 'تثبيت القائمة الجانبية مفتوحة' }).click();
  await page.getByRole('main').hover();
  await expect(sidebar).toHaveAttribute('data-sidebar-collapsed', 'false');
  const membersTile = sidebar.getByRole('button', { name: 'الأعضاء', exact: true }).locator('.nav-icon-tile');
  const style = (locator, property) => locator.evaluate((element, name) => globalThis.getComputedStyle(element)[name], property);
  const box = (locator) => locator.evaluate((element) => { const rect = element.getBoundingClientRect(); return [Math.round(rect.width), Math.round(rect.height)]; });
  const settingsGroups = page.getByRole('navigation', { name: 'مجموعات الإعدادات' });
  const generalTile = settingsGroups.getByRole('button', { name: 'عام', exact: true }).locator('.settings-card-icon');

  await openAppearanceSettings(page);
  const tileSizeBefore = await box(membersTile);
  const settingsTileSizeBefore = await box(generalTile);
  await page.getByRole('group', { name: 'اختيار نمط الألوان' }).getByRole('button', { name: 'الزجاج السائل' }).click();
  await expect(page.locator('[data-accent-mode="liquid"][data-color-icons="on"]')).toHaveCount(1);

  // Settings rows now carry section tiles too, and no tile changes size.
  await expect.poll(() => style(generalTile, 'backgroundImage')).toContain('linear-gradient');
  // UI-ICONS-02: the tiles are flat, with no glossy shine on top, and standalone card icons sit on a white tile.
  expect(await membersTile.evaluate((element) => globalThis.getComputedStyle(element, '::after').content)).toBe('none');
  await expect.poll(() => style(page.locator('.settings-card-icon:not(.app-icon-badge)').first(), 'backgroundColor')).toBe('rgb(255, 255, 255)');
  expect(await box(membersTile)).toEqual(tileSizeBefore);
  expect(await box(generalTile)).toEqual(settingsTileSizeBefore);
  // The icons stay decorative: the button names them, the drawing is hidden from screen readers.
  await expect(membersTile).toHaveAttribute('aria-hidden', 'true');
  // UI-ICONS-09: the members tile now draws its solid drawing, while outline drawings on a tile (the general
  // settings sliders) are drawn bolder, to sit with the solid ones (UI-ICONS-03).
  await expect(membersTile.locator('svg')).toHaveClass(/app-solid-glyph/);
  await expect.poll(() => style(generalTile.locator('svg'), 'strokeWidth')).toBe('2.4px');

  // The person's switch turns every section icon back to one colour, while the glass stays.
  const colourSwitch = page.getByRole('switch', { name: /أيقونات الأقسام الملوّنة/ });
  await expect(colourSwitch).toBeChecked();
  await colourSwitch.uncheck();
  await expect(page.locator('[data-accent-mode="liquid"][data-color-icons="off"]')).toHaveCount(1);
  await expect.poll(() => style(membersTile, 'backgroundImage')).toBe('none');
  await expect.poll(() => style(generalTile, 'backgroundImage')).toBe('none');
  await expect.poll(() => style(page.locator('header').first(), 'backdropFilter')).toContain('blur');
  expect(await box(membersTile)).toEqual(tileSizeBefore);

  // The switch is kept on this device and comes back on.
  await colourSwitch.check();
  await expect.poll(() => style(membersTile, 'backgroundImage')).toContain('linear-gradient');
});


test.describe('narrow sidebar on a touch screen', () => {
  test.use({ hasTouch: true });

  test('the first tap only opens the narrow sidebar, the next tap goes to the page', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockApi(page, {
      id: 'owner-touch-sidebar',
      fullName: 'مالك تجريبي',
      phone: '+249900000000',
      roles: ['OWNER'],
      permissions: ['member.read', 'report.view'],
    });
    await login(page);

    const sidebar = page.locator('aside');
    const width = () => sidebar.evaluate((element) => Math.round(element.getBoundingClientRect().width));
    const members = sidebar.getByRole('button', { name: 'الأعضاء', exact: true });
    await expect.poll(width).toBe(80);
    const hashBefore = await page.evaluate(() => globalThis.location.hash);

    // First tap: the sidebar opens and the page stays where it was.
    await members.tap();
    await expect.poll(width).toBe(288);
    expect(await page.evaluate(() => globalThis.location.hash)).toBe(hashBefore);
    await expect(members).not.toHaveAttribute('aria-current', 'page');

    // Second tap, with the sidebar open: the page opens and the sidebar folds back.
    await members.tap();
    await expect.poll(() => page.evaluate(() => globalThis.location.hash)).toBe('#/members');
    await expect(members).toHaveAttribute('aria-current', 'page');
    await expect.poll(width).toBe(80);

    // A tap outside closes a sidebar that was opened by touch.
    await members.tap();
    await expect.poll(width).toBe(288);
    await page.getByRole('main').tap({ position: { x: 20, y: 20 } });
    await expect.poll(width).toBe(80);
  });
});


test('top bar shows the staff member, and the staff menu holds the staff file, switch account and sign out', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page, {
    id: 'owner-staff-menu',
    fullName: 'سميرة محمد',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read', 'report.view'],
  });
  await login(page);

  const header = page.locator('header');
  const trigger = header.getByRole('button', { name: 'قائمة الموظف: سميرة محمد' });
  await expect(trigger).toBeVisible();
  await expect(trigger).toContainText('سميرة محمد');
  await expect(trigger).toContainText('المالك');
  // The old page title, the React label and the sign-out button are gone from the bar.
  await expect(header.getByText('واجهة React الجديدة')).toHaveCount(0);
  await expect(header.getByRole('button', { name: 'تسجيل الخروج' })).toHaveCount(0);
  await expect(header.getByRole('button', { name: 'فتح القائمة' })).toBeHidden();

  await trigger.click();
  const menu = page.getByRole('menu', { name: 'قائمة الموظف' });
  await expect(menu).toBeVisible();
  await expect(menu.getByText('ملف الموظف')).toBeVisible();
  await expect(menu.locator('[data-detail="job"]')).toContainText('المالك');
  await expect(menu.locator('[data-detail="phone"]')).toContainText('+249900000000');
  await expect(menu.getByRole('menuitem', { name: /تبديل الحساب/ })).toBeVisible();

  // Escape closes it; signing out from it returns to the sign-in screen.
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await trigger.click();
  await page.getByRole('menuitem', { name: 'تسجيل الخروج' }).click();
  await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible();
});


test('settings hold the brand and identity: the club identity is generated from a name and two colours and styles the app', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockApi(page, {
    id: 'owner-club-identity',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['member.read', 'report.view'],
  });
  await login(page);

  // The top bar has no colour button any more; settings open on brand and identity.
  await expect(page.locator('header').getByRole('button', { name: 'إعدادات مظهر الألوان' })).toHaveCount(0);
  await openAppearanceSettings(page);
  const styles = page.getByRole('group', { name: 'اختيار نمط الألوان' });
  await expect(styles.getByRole('button', { name: 'هوية النادي' })).toBeDisabled();
  await expect(page.getByRole('group', { name: 'لون القائمة الجانبية' })).toBeVisible();

  await page.getByLabel('اسم النادي').fill('Optimum Gym');
  await page.getByLabel('اللون الأساسي', { exact: true }).fill('#2c888b');
  await page.getByLabel('اللون الثانوي', { exact: true }).fill('#f53433');
  await expect(page.getByRole('button', { name: 'تطبيق على الواجهة' })).toBeDisabled();
  await page.getByRole('button', { name: 'توليد الهوية' }).click();
  await expect(page.getByRole('group', { name: 'ألوان الهوية المولّدة' })).toBeVisible();
  await page.getByRole('button', { name: 'تطبيق على الواجهة' }).click();

  const root = page.locator('[data-accent-mode]');
  await expect(root).toHaveAttribute('data-accent-mode', 'club');
  await expect.poll(() => root.evaluate((element) => element.style.getPropertyValue('--club-secondary'))).toBe('#f53433');
  await expect(page.locator('aside')).toContainText('Optimum Gym');
  await expect(styles.getByRole('button', { name: 'هوية النادي' })).toHaveAttribute('aria-pressed', 'true');
  // Buttons carry white text on the club colour, deepened enough to read.
  await expect.poll(() => page.getByRole('button', { name: 'توليد الهوية' }).evaluate((element) => globalThis.getComputedStyle(element).color)).toBe('rgb(255, 255, 255)');

  // The identity stays after a reload, then the default look comes back on request.
  await page.reload();
  await expect(page.locator('[data-accent-mode]')).toHaveAttribute('data-accent-mode', 'club');
  await page.getByRole('button', { name: 'استعادة المظهر الافتراضي' }).click();
  await expect(page.locator('[data-accent-mode]')).toHaveAttribute('data-accent-mode', 'liquid');
  await expect(page.locator('aside')).toContainText('ARIMAS GYM');
});

test('without the brand and identity permission, staff who open settings see the club identity and colour style read-only', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const branding = brandingStore({ identity: { name: 'Optimum Gym', logo: null, primary: '#2c888b', secondary: '#f53433' }, accentMode: 'club' });
  await mockApi(page, {
    id: 'staff-club-identity',
    fullName: 'موظف استقبال',
    phone: '+249922222223',
    roles: ['RECEPTIONIST'],
    permissions: ['member.read', 'settings.view'],
  }, { branding });
  await login(page);
  await page.getByLabel('الفرع').selectOption('branch-2');
  await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();

  await openAppearanceSettings(page);
  await expect(page.getByText('تعديل اسم النادي وشعاره وألوانه ونمط ألوان الواجهة يحتاج صلاحية «العلامة التجارية والهوية».')).toBeVisible();
  await expect(page.getByLabel('اسم النادي')).toHaveCount(0);
  await expect(page.getByLabel('اللون الأساسي', { exact: true })).toHaveCount(0);
  await expect(page.locator('#club-logo')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'توليد الهوية' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'تطبيق على الواجهة' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'استعادة المظهر الافتراضي' })).toHaveCount(0);

  // The club-wide colour style applies to them and cannot be changed; the sidebar stays theirs to choose.
  await expect(page.locator('[data-accent-mode]')).toHaveAttribute('data-accent-mode', 'club');
  const styles = page.getByRole('group', { name: 'اختيار نمط الألوان' });
  await expect(styles.getByRole('button', { name: 'هوية النادي' })).toHaveAttribute('aria-pressed', 'true');
  for (const name of ['هوية النادي', 'الألوان الوظيفية الهادئة']) await expect(styles.getByRole('button', { name })).toBeDisabled();
  await expect(page.getByText('يختار نمط الألوان من يملك صلاحية العلامة التجارية والهوية، ويسري على الجميع.')).toBeVisible();
  await expect(page.locator('aside')).toContainText('Optimum Gym');
  await expect(page.getByRole('group', { name: 'لون القائمة الجانبية' })).toBeVisible();

  // Nothing was sent to change the identity, and a direct attempt is refused by the server.
  expect(branding.puts).toHaveLength(0);
  const refused = await page.evaluate(async () => (await globalThis.fetch('/settings/branding', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ primaryColor: null, secondaryColor: null, accentMode: null }) })).status);
  expect(refused).toBe(403);
  expect(branding.identity).toMatchObject({ name: 'Optimum Gym' });
});

test('a club identity the owner saves on one device shows on another staff member’s device', async ({ browser, baseURL }) => {
  const branding = brandingStore();
  const ownerContext = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const staffContext = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  try {
    const owner = await ownerContext.newPage();
    await mockApi(owner, { id: 'owner-shared-identity', fullName: 'مالك تجريبي', phone: '+249900000000', roles: ['OWNER'], permissions: ['member.read'] }, { branding });
    await login(owner);
    await openAppearanceSettings(owner);
    await owner.getByLabel('اسم النادي').fill('Optimum Gym');
    await owner.getByLabel('اللون الأساسي', { exact: true }).fill('#2c888b');
    await owner.getByLabel('اللون الثانوي', { exact: true }).fill('#f53433');
    await owner.getByRole('button', { name: 'توليد الهوية' }).click();
    await owner.getByRole('button', { name: 'تطبيق على الواجهة' }).click();
    await expect(owner.getByText('حُفظت هوية النادي وطُبّقت على الواجهة في كل الأجهزة.')).toBeVisible();
    expect(branding.puts.at(-1)).toMatchObject({ clubName: 'Optimum Gym', primaryColor: '#2c888b', secondaryColor: '#f53433', accentMode: 'club' });

    // A receptionist on another device, with nothing stored there, gets the same identity from the server.
    const staff = await staffContext.newPage();
    await mockApi(staff, { id: 'staff-shared-identity', fullName: 'موظف استقبال', phone: '+249922222224', roles: ['RECEPTIONIST'], permissions: ['member.read'] }, { branding });
    await login(staff);
    await staff.getByLabel('الفرع').selectOption('branch-2');
    await staff.getByRole('button', { name: 'متابعة إلى النظام' }).click();
    await expect(staff.locator('[data-accent-mode]')).toHaveAttribute('data-accent-mode', 'club');
    await expect(staff.locator('aside')).toContainText('Optimum Gym');
    await expect.poll(() => staff.locator('[data-accent-mode]').evaluate((element) => element.style.getPropertyValue('--club-secondary'))).toBe('#f53433');
  } finally {
    await ownerContext.close();
    await staffContext.close();
  }
});

test('the identity form waits for the saved identity, follows it when it arrives and keeps edits made meanwhile', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const branding = brandingStore({
    identity: { name: 'Optimum Gym', logo: null, primary: '#2c888b', secondary: '#f53433' },
    accentMode: 'club',
    updatedAt: '2026-12-15T10:00:00.000Z',
    delayGetMs: 2500,
  });
  await mockApi(page, { id: 'owner-slow-identity', fullName: 'مالك تجريبي', phone: '+249900000000', roles: ['OWNER'], permissions: ['member.read'] }, { branding });
  await login(page);
  await openAppearanceSettings(page);

  // Opened before the saved identity arrived: nothing can be saved yet.
  await expect(page.getByText('جارٍ تحميل الهوية المحفوظة… يُفعَّل الحفظ بعد وصولها.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'تطبيق على الواجهة' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'استعادة المظهر الافتراضي' })).toBeDisabled();
  await expect(page.getByRole('group', { name: 'اختيار نمط الألوان' }).getByRole('button', { name: 'الزجاج السائل' })).toBeDisabled();

  // When it arrives, the untouched fields show it and saving opens.
  await expect(page.getByLabel('اسم النادي')).toHaveValue('Optimum Gym');
  await expect(page.getByLabel('اللون الأساسي', { exact: true })).toHaveValue('#2c888b');
  await expect(page.getByText('جارٍ تحميل الهوية المحفوظة… يُفعَّل الحفظ بعد وصولها.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'تطبيق على الواجهة' })).toBeEnabled();
  await page.getByRole('button', { name: 'تطبيق على الواجهة' }).click();
  await expect(page.getByText('حُفظت هوية النادي وطُبّقت على الواجهة في كل الأجهزة.')).toBeVisible();
  expect(branding.puts.at(-1)).toMatchObject({ clubName: 'Optimum Gym', primaryColor: '#2c888b', expectedUpdatedAt: '2026-12-15T10:00:00.000Z' });

  // Another device renames the club. After a reload, an edit typed before that newer copy arrives stays as typed.
  branding.identity = { ...branding.identity, name: 'Optimum Gym Club' };
  await page.reload();
  await openAppearanceSettings(page);
  await page.getByLabel('اسم النادي').fill('Optimum Gym Khartoum');
  await expect(page.getByText('وصلت هوية محفوظة أحدث. تعديلاتك باقية؛ راجعها قبل التطبيق.')).toBeVisible();
  await expect(page.getByLabel('اسم النادي')).toHaveValue('Optimum Gym Khartoum');
});

test('a save based on an identity another device has since changed is refused, and the newer one loads', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const branding = brandingStore({
    identity: { name: 'Optimum Gym', logo: null, primary: '#2c888b', secondary: '#f53433' },
    accentMode: 'club',
    updatedAt: '2026-12-15T10:00:00.000Z',
  });
  await mockApi(page, { id: 'owner-stale-identity', fullName: 'مالك تجريبي', phone: '+249900000000', roles: ['OWNER'], permissions: ['member.read'] }, { branding });
  await login(page);
  await openAppearanceSettings(page);
  await expect(page.getByLabel('اسم النادي')).toHaveValue('Optimum Gym');

  // Meanwhile another device saves a newer identity.
  branding.identity = { name: 'Optimum Gym Omdurman', logo: null, primary: '#1d4ed8', secondary: '#f59e0b' };
  branding.updatedAt = '2026-12-15T11:00:00.000Z';

  await page.getByLabel('اسم النادي').fill('Optimum Gym Bahri');
  await page.getByRole('button', { name: 'توليد الهوية' }).click();
  await page.getByRole('button', { name: 'تطبيق على الواجهة' }).click();
  await expect(page.getByText('غُيّرت الهوية من جهاز آخر قبل قليل، فلم يُحفظ شيء. حمّلتُ الهوية الأحدث؛ راجع الحقول ثم طبّق مجدداً.')).toBeVisible();
  expect(branding.identity.name).toBe('Optimum Gym Omdurman');
  // The newer identity now styles the app; the owner's own edit is still in the field to decide on.
  await expect(page.locator('aside')).toContainText('Optimum Gym Omdurman');
  await expect(page.getByLabel('اسم النادي')).toHaveValue('Optimum Gym Bahri');
});

test('users sidebar menu separates the user list from creating a new user', async ({ page }) => {
  await mockApi(page, {
    id: 'owner-users-menu',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['staff.manage', 'staff.read', 'staff.create', 'staff.update', 'staff.password.reset', 'staff.status'],
    branchPermissions: [{ branchId: null, permissions: ['staff.manage', 'staff.read', 'staff.create', 'staff.update', 'staff.password.reset', 'staff.status'] }],
  });
  await page.route('**/staff', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify([]),
  }));

  await login(page);
  if (await page.getByRole('heading', { name: 'اختر فرع العمل' }).isVisible().catch(() => false)) {
    await page.getByLabel('الفرع').selectOption('branch-1');
    await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();
  }

  const navigation = page.getByRole('navigation', { name: 'التنقل الرئيسي' });
  const usersGroup = navigation.getByRole('button', { name: 'المستخدمون', exact: true });
  await expect(usersGroup).toBeVisible();
  await expect(navigation.getByRole('button', { name: 'قائمة المستخدمين' })).toBeVisible();
  await expect(navigation.getByRole('button', { name: 'مستخدم جديد' })).toBeVisible();

  await navigation.getByRole('button', { name: 'قائمة المستخدمين' }).click();
  await expect(page.getByRole('heading', { name: 'الموظفون', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'إضافة موظف', level: 1 })).toHaveCount(0);

  await navigation.getByRole('button', { name: 'مستخدم جديد' }).click();
  await expect(page.getByRole('heading', { name: 'إضافة موظف', level: 1 })).toBeVisible();
  await expect(page.getByLabel('الاسم *', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'حفظ الموظف' })).toBeVisible();
});

test('the notification centre lists alert cards by category, opens their screens and marks them read', async ({ page }) => {
  const branch = '00000000-0000-4000-8000-000000000001';
  const notifications = notificationStore([
    { key: 'cash.session_left_open:00000000-0000-4000-8000-0000000000c1', kind: 'cash.session_left_open', category: 'team', branchId: branch, branchName: 'الخرطوم', at: new Date(Date.now() - 20 * 3_600_000).toISOString(), staffName: 'أحمد' },
    { key: 'leads.follow_up_due:' + branch + ':2026-12-17', kind: 'leads.follow_up_due', category: 'messages', branchId: branch, branchName: 'الخرطوم', at: new Date(Date.now() - 2 * 3_600_000).toISOString(), count: 3 },
    { key: 'subscriptions.expiring:00000000-0000-4000-8000-0000000000a1:2099-01-01', kind: 'subscriptions.expiring', category: 'subscriptions', branchId: branch, branchName: 'الخرطوم', at: '2098-12-31T22:00:00.000Z', memberId: 'member-1', memberName: 'أمنية كمال', planName: 'شهري' },
  ]);
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000', roles: ['OWNER'],
    permissions: ['subscription.expiring.manage', 'lead.manage', 'cash.session'],
    branchPermissions: [{ branchId: null, permissions: ['subscription.expiring.manage', 'lead.manage', 'cash.session'] }],
  }, { notifications });
  await page.route('**/subscriptions/expiring**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 20, withinDays: 7, expiredDays: 0, truncated: false }) }));
  await login(page);

  const bell = page.getByRole('button', { name: 'الإشعارات: 3 غير مقروء' });
  await expect(bell).toBeVisible();
  await bell.click();
  const panel = page.getByRole('dialog', { name: 'مركز الإشعارات' });
  await expect(panel.locator('.notification-card')).toHaveCount(3);
  await expect(panel.getByText('أمنية كمال: الاشتراك على وشك الانتهاء')).toBeVisible();
  await expect(panel.getByText('متابعات متأخرة')).toBeVisible();
  await expect(panel.getByText('منذ ساعتين')).toBeVisible();

  // Categories filter the cards and show their counts.
  await panel.getByRole('button', { name: /المالية والصندوق/ }).click();
  await expect(panel.locator('.notification-card')).toHaveCount(1);
  await expect(panel.getByText('صندوق لم يُغلق')).toBeVisible();
  await panel.getByRole('button', { name: 'تعليم كمقروء: صندوق لم يُغلق' }).click();
  await expect(page.getByRole('button', { name: 'الإشعارات: 2 غير مقروء' })).toBeVisible();

  // A card's button opens its screen and marks it read.
  // Reset both independent filters: changing read status must not leave the finance category active.
  await panel.locator('[role="group"][aria-label="تصنيف الإشعارات"] button').first().click();
  await panel.getByRole('group', { name: 'حالة القراءة' }).getByRole('button', { name: 'الكل', exact: true }).click();
  const renewalCard = panel.locator('.notification-card[data-kind="subscriptions.expiring"]');
  await expect(renewalCard).toBeVisible();
  await renewalCard.getByRole('button', { name: 'قائمة التجديد', exact: true }).click();
  await expect(page).toHaveURL(/#\/club\/expiring$/);
  await expect(panel).toHaveCount(0);
  expect(notifications.reads).toEqual([
    'cash.session_left_open:00000000-0000-4000-8000-0000000000c1',
    'subscriptions.expiring:00000000-0000-4000-8000-0000000000a1:2099-01-01',
  ]);

  await page.getByRole('button', { name: 'الإشعارات: 1 غير مقروء' }).click();
  await page.getByRole('button', { name: 'تعليم الكل كمقروء' }).click();
  await expect(page.getByRole('button', { name: 'الإشعارات', exact: true })).toBeVisible();
});

test('staff without any alert permission have no bell', async ({ page }) => {
  await mockApi(page, {
    id: 'trainer-1', fullName: 'مدرب', phone: '+249900000003', roles: ['TRAINER'],
    permissions: ['member.read'], branchPermissions: [{ branchId: null, permissions: ['member.read'] }],
  });
  await login(page);
  await expect(page.getByRole('heading', { name: 'اختر فرع العمل' })).toBeVisible();
  await page.getByLabel('الفرع').selectOption('branch-1');
  await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();
  await expect(page.getByRole('button', { name: 'تغيير اللغة' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^الإشعارات/ })).toHaveCount(0);
});

test('on a phone the notification centre fits the screen, and "show all" covers it', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const branch = '00000000-0000-4000-8000-000000000001';
  const many = Array.from({ length: 12 }, (_, i) => ({
    key: 'subscriptions.expiring:00000000-0000-4000-8000-' + String(i).padStart(12, '0') + ':2099-01-01',
    kind: 'subscriptions.expiring', category: 'subscriptions', branchId: branch, branchName: 'الخرطوم', at: '2098-12-31T22:00:00.000Z',
    memberId: 'member-' + i, memberName: 'عميل رقم ' + (i + 1) + ' باسم طويل لاختبار الالتفاف', planName: 'شهري',
  }));
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000', roles: ['OWNER'],
    permissions: ['subscription.expiring.manage', 'lead.manage', 'cash.session'],
    branchPermissions: [{ branchId: null, permissions: ['subscription.expiring.manage', 'lead.manage', 'cash.session'] }],
  }, { notifications: notificationStore(many) });
  await login(page);

  // The top bar fits: nothing pushes the page sideways.
  const bell = page.getByRole('button', { name: 'الإشعارات: 12 غير مقروء' });
  await expect(bell).toBeVisible();
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await bell.click();
  const panel = page.getByRole('dialog', { name: 'مركز الإشعارات' });
  await expect(panel).toHaveAttribute('data-layout', 'phone');
  const sheet = await panel.boundingBox();
  expect(sheet.x).toBeGreaterThanOrEqual(0);
  expect(sheet.x + sheet.width).toBeLessThanOrEqual(360);
  expect(sheet.y + sheet.height).toBeLessThanOrEqual(740);
  expect(sheet.width).toBeGreaterThan(330);
  // Each card and its buttons stay inside the sheet.
  const card = panel.locator('.notification-card').first();
  const cardBox = await card.boundingBox();
  expect(cardBox.x).toBeGreaterThanOrEqual(sheet.x);
  expect(cardBox.x + cardBox.width).toBeLessThanOrEqual(sheet.x + sheet.width);
  for (const button of await card.getByRole('button').all()) {
    const box = await button.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(cardBox.x);
    expect(box.x + box.width).toBeLessThanOrEqual(cardBox.x + cardBox.width + 0.5);
  }

  await panel.getByRole('button', { name: /عرض جميع الإشعارات/ }).click();
  await expect(panel).toHaveAttribute('data-layout', 'full');
  const full = await panel.boundingBox();
  expect(full.height).toBeGreaterThan(700);
  expect(full.width).toBeGreaterThan(340);
  await expect(panel.locator('.notification-card')).toHaveCount(12);
  // Tapping outside or Escape closes it.
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});

test('on a wide screen the notification centre is a dropdown under the bell that stays on screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await mockApi(page, {
    id: 'owner-1', fullName: 'مالك تجريبي', phone: '+249900000000', roles: ['OWNER'],
    permissions: ['lead.manage'], branchPermissions: [{ branchId: null, permissions: ['lead.manage'] }],
  }, { notifications: notificationStore([{ key: 'leads.follow_up_due:00000000-0000-4000-8000-000000000001:2026-12-17', kind: 'leads.follow_up_due', category: 'messages', branchId: '00000000-0000-4000-8000-000000000001', branchName: 'الخرطوم', at: new Date(Date.now() - 3_600_000).toISOString(), count: 2 }]) });
  await login(page);
  const bell = page.getByRole('button', { name: 'الإشعارات: 1 غير مقروء' });
  await bell.click();
  const panel = page.getByRole('dialog', { name: 'مركز الإشعارات' });
  await expect(panel).toHaveAttribute('data-layout', 'dropdown');
  const box = await panel.boundingBox();
  const bellBox = await bell.boundingBox();
  expect(box.y).toBeGreaterThan(bellBox.y + bellBox.height - 1);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(1280);
  expect(box.width).toBeLessThanOrEqual(417);
  await page.mouse.click(640, 600);
  await expect(panel).toHaveCount(0);
});
