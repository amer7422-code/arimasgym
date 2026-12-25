'use strict';

const { test, expect } = require('@playwright/test');

const branches = [
  { id: 'branch-1', code: 'KRT1', name: 'الخرطوم', isActive: true },
  { id: 'branch-2', code: 'OMD1', name: 'أم درمان', isActive: true },
];

async function mockAuth(page, user) {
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
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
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
}

async function login(page) {
  await page.goto('/admin-v2/');
  await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible();
  await page.getByLabel('رقم الهاتف أو اسم المستخدم').fill('+249900000000');
  await page.getByLabel('كلمة المرور').fill('test-password');
  await page.getByRole('button', { name: 'دخول إلى النظام' }).click();
}

test('dashboard overview uses the selected branch summary and exposes only permitted quick actions', async ({ page }) => {
  await mockAuth(page, {
    id: 'owner-1',
    fullName: 'مالك تجريبي',
    phone: '+249900000000',
    roles: ['OWNER'],
    permissions: ['report.view', 'checkin.record', 'member.read', 'lead.manage', 'cash.session', 'invoice.read'],
    branchPermissions: [{ branchId: null, permissions: ['report.view', 'checkin.record', 'member.read', 'lead.manage', 'cash.session', 'invoice.read'] }],
  });
  const requests = [];
  // DASH-LOOK-01: the revenue card, the numbers on the cards and the alerts panel each read their own route.
  await page.route('**/reports/revenue-glance**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      branchId: 'branch-1',
      currency: 'SDG',
      today: { date: '2026-12-02', revenue: '700.00', expenses: '0.00', net: '700.00' },
      month: { from: '2026-12-01', to: '2026-12-02', revenue: '37790700.00', expenses: '0.00', net: '37790700.00' },
      previous: { from: '2026-11-01', to: '2026-11-02', revenue: '100.00', expenses: '0.00', net: '100.00' },
      change: { revenue: -35.7, expenses: null, net: 2.8 },
      daily: [{ date: '2026-12-01', revenue: '900.00' }, { date: '2026-12-02', revenue: '700.00' }],
      otherCurrencies: [],
    }),
  }));
  await page.route('**/dashboard-cards**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      branchId: 'branch-1',
      members: { active: 165, inactive: 5, newThisMonth: 60, newLastMonth: 120 },
      subscriptions: { active: 171, soldThisMonth: 109, soldLastMonth: 190, endingSoon: 58, endingSoonDays: 7 },
      ended: { total: 437, thisMonth: 116 },
      frozen: { total: 14 },
      plans: null,
      leads: { open: 21, followUpsDue: 6 },
      team: null,
    }),
  }));
  await page.route('**/notifications', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      items: [{ key: 'subscriptions.ended:1:2026-12-01', kind: 'subscriptions.ended', category: 'subscriptions', branchId: 'branch-1', branchName: 'الخرطوم', at: '2026-12-01T00:00:00.000Z', memberId: 'member-1', memberName: 'عضو تجريبي', planName: 'شهري', read: false }],
      unreadCount: 1,
      truncated: false,
      receiving: ['subscriptions.ended'],
    }),
  }));
  await page.route('**/members**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 50 }) }));
  await page.route('**/check-ins**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 50 }) }));
  await page.route('**/reports/summary**', async (route) => {
    const url = new URL(route.request().url());
    requests.push({ method: route.request().method(), branchId: url.searchParams.get('branchId') });
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        from: url.searchParams.get('from'),
        to: url.searchParams.get('to'),
        total: {
          revenueByCurrency: { SDG: '1500.00' },
          collectionsByCurrency: { SDG: { net: '1200.00' } },
          checkInsAllowed: 12,
          checkInsDenied: 2,
          newMembers: 3,
          newSubscriptions: 4,
        },
        branches: [{
          branch: { id: 'branch-1', code: 'KRT1', name: 'الخرطوم', currency: 'SDG' },
          revenueByCurrency: { SDG: '1500.00' },
          collectionsByCurrency: { SDG: { net: '1200.00' } },
          checkInsAllowed: 12,
          checkInsDenied: 2,
          newMembers: 3,
          newSubscriptions: 4,
        }],
      }),
    });
  });

  await login(page);
  await expect(page.getByRole('heading', { name: /مرحبًا/ })).toBeVisible();
  const welcome = page.getByRole('region', { name: 'رسائل الترحيب' });
  await expect(welcome).toBeVisible();
  await expect(welcome.getByText('الفرع النشط: الخرطوم')).toBeVisible();
  await welcome.getByRole('button', { name: 'الرسالة 3 من 9' }).click();
  await expect(welcome.getByRole('button', { name: 'الرسالة 3 من 9' })).toHaveAttribute('aria-current', 'true');
  await expect(welcome.getByRole('heading', { name: 'الحديد لا يكذب أبداً' })).toBeVisible();
  await welcome.getByRole('button', { name: 'إيقاف التبديل التلقائي' }).click();
  await expect(welcome.getByRole('button', { name: 'تشغيل التبديل التلقائي' })).toBeVisible();
  // The alerts panel is a complementary area too, so the sidebar is found by its own class.
  const sidebar = page.locator('.app-sidebar');
  const contentShell = page.locator('.app-sidebar + div');
  await expect.poll(() => sidebar.evaluate((element) => Math.round(element.getBoundingClientRect().width))).toBe(80);
  const contentWidthBeforeHover = await contentShell.evaluate((element) => Math.round(element.getBoundingClientRect().width));
  const clubGroup = sidebar.getByRole('button', { name: 'إدارة النادي' });
  const headerHeightBeforeHover = await sidebar.locator(':scope > div').first().evaluate((element) => element.getBoundingClientRect().height);
  await sidebar.hover();
  await expect.poll(() => sidebar.evaluate((element) => Math.round(element.getBoundingClientRect().width))).toBe(288);
  // An unpinned sidebar overlays the page while expanded; the page's layout width must not shrink.
  await expect.poll(() => contentShell.evaluate((element) => Math.round(element.getBoundingClientRect().width))).toBe(contentWidthBeforeHover);
  await expect(sidebar.getByRole('button', { name: 'الأعضاء' })).toBeVisible();
  // The menu may shift a few pixels while its internal gaps and padding animate; it must remain visible.
  await expect(clubGroup).toBeVisible();
  await expect.poll(() => sidebar.locator(':scope > div').first().evaluate((element) => element.getBoundingClientRect().height)).toBe(headerHeightBeforeHover);

  await sidebar.getByRole('button', { name: 'تثبيت القائمة الجانبية مفتوحة' }).click();
  await page.getByRole('main').hover();
  await expect.poll(() => sidebar.evaluate((element) => Math.round(element.getBoundingClientRect().width))).toBe(288);
  await expect(sidebar.getByRole('button', { name: 'إلغاء تثبيت القائمة الجانبية' })).toBeVisible();

  await sidebar.hover();
  await sidebar.getByRole('button', { name: 'إلغاء تثبيت القائمة الجانبية' }).click();
  await page.getByRole('main').hover();
  await expect.poll(() => sidebar.evaluate((element) => Math.round(element.getBoundingClientRect().width))).toBe(80);
  await expect(sidebar.getByRole('button', { name: 'الأعضاء' })).toBeVisible();
  await expect(sidebar.getByRole('button', { name: 'إدارة النادي' })).toBeVisible();
  await expect(sidebar.locator('section.space-y-1 > button svg.h-5')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'ملخص اليوم' })).toBeVisible();
  await expect(page.getByText('12', { exact: true }).first()).toBeVisible();
  const deniedCheckInsCard = page.getByRole('article').filter({ hasText: 'دخول مرفوض' });
  await expect(deniedCheckInsCard.getByText('2', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('3', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('4', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('1,500.00 SDG')).toBeVisible();
  await expect(page.getByText('1,200.00 SDG')).toBeVisible();
  await expect(page.getByRole('main').getByRole('button', { name: /الاستقبال والحضور/ })).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('button', { name: /إدارة الأعضاء/ })).toBeVisible();
  await expect(page.getByRole('main').getByRole('button', { name: /العملاء المحتملون/ })).toBeVisible();
  await expect(page.getByRole('main').getByRole('button', { name: /الصندوق والمدفوعات/ })).toBeVisible();
  await expect(page.getByRole('main').getByRole('button', { name: /الفواتير/ })).toBeVisible();
  await expect.poll(() => requests.length).toBe(1);
  expect(requests).toEqual([{ method: 'GET', branchId: 'branch-1' }]);

  // The look of the owner's picture: revenue card, coloured buttons, numbers with whole chips, and the alerts panel.
  const revenue = page.getByRole('region', { name: 'لمحة الإيرادات' });
  await expect(revenue.getByText('37,790,700.00').first()).toBeVisible();
  await expect(revenue.locator('.dash-bar')).toHaveCount(2);
  await expect(page.locator('.dash-look')).toHaveAttribute('data-bright', '');
  const main = page.getByRole('main');
  await expect(main.locator('button[data-section="members"]')).toContainText('165');
  await expect(main.locator('button[data-section="endedSubscriptions"]')).toContainText('437');
  await expect(main.getByRole('button', { name: 'تسجيل حضور', exact: true })).toBeVisible();
  await expect(main.getByRole('button', { name: 'تسجيل دفعة', exact: true })).toHaveCount(0);
  const alertsPanel = page.locator('#dashboard-alerts');
  await alertsPanel.getByRole('button', { name: /التجديدات/ }).click();
  await expect(alertsPanel.getByText('عضو تجريبي: انتهى الاشتراك ولم يُجدَّد')).toBeVisible();
  await main.getByRole('button', { name: 'تسجيل حضور', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'ابحث عن عضو بالاسم أو الهاتف أو رقم العضوية…' })).toBeFocused();

  for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await page.evaluate(() => ({
      viewport: globalThis.document.documentElement.clientWidth,
      document: globalThis.document.documentElement.scrollWidth,
      body: globalThis.document.body.scrollWidth,
    }));
    expect(dimensions.document, `document overflow at ${width}px: ${JSON.stringify(dimensions)}`).toBeLessThanOrEqual(dimensions.viewport);
    expect(dimensions.body, `body overflow at ${width}px: ${JSON.stringify(dimensions)}`).toBeLessThanOrEqual(dimensions.viewport);
    // No chip or label may be cut off inside its card, as they were in the reference picture.
    const cut = await page.locator('.dash-card').evaluateAll((cards) => cards.filter((card) => card.scrollWidth > card.clientWidth + 1).map((card) => card.dataset.section));
    expect(cut, `cut-off cards at ${width}px`).toEqual([]);
  }

  await page.getByRole('main').getByRole('button', { name: /إدارة الأعضاء/ }).click();
  await expect(page.getByRole('heading', { name: 'الأعضاء' })).toBeVisible();
});

test('dashboard does not request financial or operational KPIs without report.view', async ({ page }) => {
  await mockAuth(page, {
    id: 'reception-1',
    fullName: 'موظف استقبال',
    phone: '+249911111111',
    roles: ['RECEPTIONIST'],
    permissions: ['checkin.record', 'member.read'],
    branchPermissions: [{ branchId: 'branch-1', permissions: ['checkin.record', 'member.read'] }],
  });
  const summaryRequests = [];
  await page.route('**/check-ins**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 50 }) }));
  await page.route('**/reports/summary**', async (route) => {
    summaryRequests.push(route.request().url());
    return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ message: 'Forbidden' }) });
  });

  await login(page);
  await expect(page.getByRole('heading', { name: 'اختر فرع العمل' })).toBeVisible();
  await page.getByLabel('الفرع').selectOption('branch-1');
  await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();
  await expect(page.getByRole('heading', { name: /مرحبًا/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'تخصيص الداشبورد' })).toHaveCount(0);
  await expect(page.getByText('ليس لديك الصلاحية، راجع مدير فرعك.')).toBeVisible();
  await expect(page.getByRole('main').getByRole('button', { name: /الاستقبال والحضور/ })).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('button', { name: /إدارة الأعضاء/ })).toBeVisible();
  await expect(page.getByRole('main').getByRole('button', { name: /التقارير والتحليلات/ })).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('button', { name: /الصندوق والمدفوعات/ })).toHaveCount(0);
  await page.waitForTimeout(100);
  expect(summaryRequests).toEqual([]);
});


test('dashboard keeps one unified search and preserves attendance history visibility preferences', async ({ page }) => {
  await mockAuth(page, {
    id: 'reception-custom-1',
    fullName: 'موظف استقبال',
    phone: '+249922222222',
    roles: ['RECEPTIONIST'],
    permissions: ['checkin.record', 'checkin.history.read', 'member.read'],
    branchPermissions: [{ branchId: 'branch-1', permissions: ['checkin.record', 'checkin.history.read', 'member.read'] }],
  });
  await page.route('**/check-ins**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 50 }),
  }));
  await page.route('**/dashboard-customization/access', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ enabled: true, source: 'ROLE' }),
  }));

  await login(page);
  await page.getByLabel('الفرع').selectOption('branch-1');
  await page.getByRole('button', { name: 'متابعة إلى النظام' }).click();
  await expect(page.getByRole('textbox', { name: 'ابحث عن عضو بالاسم أو الهاتف أو رقم العضوية…' })).toBeVisible();
  await expect(page.getByLabel('رقم العضوية أو رمز QR')).toHaveCount(0);
  await expect(page.getByRole('textbox')).toHaveCount(1);
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' }).getByRole('button', { name: 'الاستقبال والحضور' })).toHaveCount(0);

  // DASH-DND-01: the six-dot handles show only after "تخصيص الداشبورد" is pressed, and the up/down buttons are gone.
  await expect(page.getByRole('button', { name: 'اسحب لتحريك العنصر' })).toHaveCount(0);
  await page.getByRole('button', { name: 'تخصيص الداشبورد' }).click();
  await expect(page.locator('#dashboard-attendance')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'حركة الحضور' })).toBeVisible();
  await expect(page.getByRole('button', { name: /تحريك العنصر لأ(على|سفل)/ })).toHaveCount(0);
  await expect(page.getByRole('main').locator('button[data-section="members"] svg.lucide-arrow-left')).toHaveCount(0);
  // Attendance history remains independently customizable without a second check-in input; its handle moves it by keyboard.
  await page.locator('#dashboard-attendance').getByRole('button', { name: 'اسحب لتحريك العنصر' }).press('ArrowUp');
  await expect.poll(() => page.locator('#dashboard-attendance').evaluate((element) => globalThis.getComputedStyle(element).order)).toBe('4');
  const attendanceOrder = await page.evaluate(() => JSON.parse(globalThis.localStorage.getItem('arimas.dashboard.widgets.v1.reception-custom-1') || '{}'));
  expect(attendanceOrder.order).toEqual(['glance', 'shortcuts', 'quick', 'alerts', 'attendance', 'summary']);
  const reordered = await page.evaluate(() => JSON.parse(globalThis.localStorage.getItem('arimas.dashboard.widgets.v1.reception-custom-1') || '{}'));
  expect(reordered.order).toEqual(['glance', 'shortcuts', 'quick', 'alerts', 'attendance', 'summary']);
  await expect(page.getByRole('main').getByRole('button', { name: /الاستقبال والحضور/ })).toHaveCount(0);
  const quickActionGroup = page.getByRole('group', { name: 'تخصيص الإجراءات السريعة' });
  await expect(quickActionGroup.getByLabel('إدارة الأعضاء')).toBeVisible();
  await expect(quickActionGroup.getByLabel('التقارير والتحليلات')).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('button', { name: 'اسحب لتحريك إدارة الأعضاء' })).toBeVisible();
  await quickActionGroup.getByLabel('إدارة الأعضاء').uncheck();
  await expect(page.getByRole('main').locator('button[data-section="members"]')).toHaveCount(0);
  const quickActionsSaved = await page.evaluate(() => globalThis.localStorage.getItem('arimas.dashboard.quick-actions.v1.reception-custom-1'));
  expect(quickActionsSaved).toContain('"members":false');
  await page.getByRole('button', { name: 'استعادة الإجراءات الافتراضية' }).click();
  await expect(page.getByRole('main').locator('button[data-section="members"]')).toBeVisible();
  // Closing the customize panel hides every six-dot handle again.
  await page.getByRole('button', { name: 'تخصيص الداشبورد' }).click();
  await expect(page.getByRole('button', { name: /اسحب لتحريك/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'تخصيص الداشبورد' }).click();
  await page.getByLabel('حركة الحضور').uncheck();
  await expect(page.locator('#dashboard-attendance')).toHaveCount(0);
  const saved = await page.evaluate(() => globalThis.localStorage.getItem('arimas.dashboard.widgets.v1.reception-custom-1'));
  expect(saved).toContain('"attendance":false');
});

test('dashboard global search is enabled by default, searches from the first character and opens only branch-scoped member results', async ({ page }) => {
  await mockAuth(page, {
    id: 'search-owner-1',
    fullName: 'مالك البحث',
    phone: '+249900000001',
    roles: ['OWNER'],
    permissions: ['member.read'],
    branchPermissions: [{ branchId: null, permissions: ['member.read'] }],
  });
  const searches = [];
  await page.route('**/members**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/members') {
      searches.push({ q: url.searchParams.get('q'), branchId: url.searchParams.get('branchId'), pageSize: url.searchParams.get('pageSize') });
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [{ id: '11111111-1111-4111-8111-111111111111', memberNo: 42, fullName: 'أحمد محمد', phone: '+249911111111', status: 'ACTIVE' }],
          total: 1,
          page: 1,
          pageSize: 6,
        }),
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
  });
  await page.route('**/reports/summary**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ total: null, branches: [] }) }));

  await login(page);
  await expect(page.getByRole('heading', { name: /مرحبًا/ })).toBeVisible();
  const search = page.getByRole('textbox', { name: 'ابحث عن عضو بالاسم أو الهاتف أو رقم العضوية…' });
  await expect(search).toBeEnabled();
  await search.fill('أ');
  await expect(page.getByRole('button', { name: /أحمد محمد/ })).toBeVisible();
  await expect.poll(() => searches.length).toBe(1);
  expect(searches[0]).toEqual({ q: 'أ', branchId: 'branch-1', pageSize: '6' });

  await page.getByRole('button', { name: /أحمد محمد/ }).click();
  await expect.poll(() => page.evaluate(() => globalThis.location.hash)).toBe('#/members/11111111-1111-4111-8111-111111111111');

  await page.goto('/admin-v2/#/');
  await expect(page.getByRole('heading', { name: /مرحبًا/ })).toBeVisible();
  const searchAgain = page.getByRole('textbox', { name: 'ابحث عن عضو بالاسم أو الهاتف أو رقم العضوية…' });
  await searchAgain.fill('أ');
  await expect(page.getByRole('button', { name: /أحمد محمد/ })).toBeVisible();
  const settingsButton = page.getByRole('button', { name: 'إعدادات البحث', exact: true });
  await settingsButton.click();
  const settings = page.getByRole('dialog', { name: 'إعدادات البحث' });
  await expect(settings).toBeVisible();
  const allMethodsSwitch = settings.getByRole('switch', { name: /تفعيل جميع طرق البحث/ });
  await expect(allMethodsSwitch).toHaveAttribute('aria-checked', 'true');
  await allMethodsSwitch.click();
  await expect(allMethodsSwitch).toHaveAttribute('aria-checked', 'false');
  await expect(searchAgain).toBeDisabled();
  await settingsButton.click();
  await expect(settings).toBeHidden();
  await settingsButton.click();
  await settings.getByRole('switch', { name: /تفعيل جميع طرق البحث/ }).click();
  await expect(searchAgain).toBeEnabled();
  await settings.getByRole('button', { name: 'إغلاق إعدادات البحث' }).click();
  await expect(settings).toBeHidden();
  await searchAgain.fill('أ');
  await expect(page.getByRole('button', { name: /أحمد محمد/ })).toBeVisible();
  await page.getByRole('button', { name: 'مسح البحث' }).click();
  await expect(page.getByRole('button', { name: /أحمد محمد/ })).toHaveCount(0);
});
