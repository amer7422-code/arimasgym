// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {
    constructor(
      message: string,
      readonly status: number,
    ) {
      super(message);
    }
  },
  apiRequest: mocks.apiRequest,
}));
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ branchId: 'b1', hasPermission: () => true }),
}));

import type { NotificationItem } from '../../shared/NotificationBell';
import DashboardAlertsPanel, {
  branchAlerts,
  inAlertsTab,
} from './DashboardAlertsPanel';
import { contrastRatio } from '../../shared/clubIdentity';
import DashboardShortcuts from './DashboardShortcuts';
import InstalmentsOverdueBanner from './InstalmentsOverdueBanner';
import RevenueGlanceCard, { type RevenueGlance } from './RevenueGlanceCard';
import {
  mergeShownOrder,
  quickOrderFrom,
  shownFrom,
  QUICK_ACTION_IDS,
  widgetOrderFrom,
  WIDGET_IDS,
} from './dashboardPreferences';
import {
  cardFigures,
  changeChip,
  type DashboardCards,
} from './useDashboardCards';

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  mocks.apiRequest.mockReset();
});
afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

async function render(node: ReactNode) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(node));
  return container;
}
const button = (view: HTMLElement, label: string) =>
  Array.from(view.querySelectorAll('button')).find((b) =>
    b.textContent?.includes(label),
  ) as HTMLButtonElement;

const glance: RevenueGlance = {
  branchId: 'b1',
  currency: 'SDG',
  today: {
    date: '2026-12-03',
    revenue: '500.00',
    expenses: '0.00',
    net: '500.00',
  },
  month: {
    from: '2026-12-01',
    to: '2026-12-03',
    revenue: '37790700.00',
    expenses: '200.00',
    net: '-20.00',
  },
  previous: {
    from: '2026-11-01',
    to: '2026-11-03',
    revenue: '1.00',
    expenses: '1.00',
    net: '1.00',
  },
  change: { revenue: -35.7, expenses: 12, net: null },
  daily: [
    { date: '2026-12-01', revenue: '1000.00' },
    { date: '2026-12-02', revenue: '0.00' },
    { date: '2026-12-03', revenue: '500.00' },
  ],
  otherCurrencies: ['USD'],
};

describe('dashboard layout preferences (DASH-LOOK-01)', () => {
  it('moves a stored old default to the new order and keeps an order somebody chose', () => {
    expect(widgetOrderFrom(null)).toEqual(WIDGET_IDS);
    expect(widgetOrderFrom(['attendance', 'summary', 'quick'])).toEqual(
      WIDGET_IDS,
    );
    expect(widgetOrderFrom(['summary', 'attendance', 'quick'])).toEqual([
      'glance',
      'shortcuts',
      'summary',
      'attendance',
      'quick',
      'alerts',
    ]);
    expect(widgetOrderFrom(['quick', 'quick', 'unknown'])).toEqual([
      'glance',
      'shortcuts',
      'quick',
      'alerts',
      'summary',
      'attendance',
    ]);
  });

  it('does the same for the cards, and never loses one', () => {
    expect(
      quickOrderFrom([
        'members',
        'leads',
        'pos',
        'cash',
        'invoices',
        'audit',
        'reports',
        'import',
        'administration',
        'services',
        'serviceBookings',
        'expiring',
      ]),
    ).toEqual(QUICK_ACTION_IDS);
    const chosen = quickOrderFrom(['cash', 'members']);
    expect(chosen.slice(0, 2)).toEqual(['cash', 'members']);
    expect([...chosen].sort()).toEqual([...QUICK_ACTION_IDS].sort());
  });

  it('keeps hidden sections in place when the shown ones move', () => {
    expect(mergeShownOrder(['a', 'hidden', 'b', 'c'], ['c', 'a', 'b'])).toEqual(
      ['c', 'hidden', 'a', 'b'],
    );
  });

  it('shows everything but what the user switched off', () => {
    expect(shownFrom({ quick: false }, WIDGET_IDS)).toMatchObject({
      quick: false,
      glance: true,
    });
    expect(shownFrom('broken', WIDGET_IDS).attendance).toBe(true);
  });
});

describe('dashboard card numbers', () => {
  const cards: DashboardCards = {
    branchId: 'b1',
    members: { active: 165, inactive: 0, newThisMonth: 60, newLastMonth: 120 },
    subscriptions: {
      active: 171,
      soldThisMonth: 109,
      soldLastMonth: 0,
      endingSoon: 58,
      endingSoonDays: 7,
    },
    ended: { total: 437, thisMonth: 116 },
    frozen: { total: 4 },
    plans: null,
    leads: null,
    team: null,
  };

  it('writes each number with its chips, and nothing for a group the server left out', () => {
    const figures = cardFigures(cards, true, 'ar-EG');
    expect(figures.members?.value).toBe('165');
    expect(figures.members?.chips.map((chip) => chip.label)).toEqual([
      '60 جديد هذا الشهر',
      'أقل 50% من الشهر الماضي',
    ]);
    expect(figures.subscriptions?.chips.map((chip) => chip.label)).toEqual([
      '109 بيعت هذا الشهر',
      '58 تنتهي خلال 7 يوماً',
    ]);
    expect(figures.endedSubscriptions?.value).toBe('437');
    expect(figures.plans).toBeUndefined();
    expect(cardFigures(null, true, 'ar-EG')).toEqual({});
  });

  it('gives no change without anything to compare with', () => {
    expect(changeChip(5, 0, false, 'en-GB')).toEqual([]);
    expect(changeChip(5, 5, false, 'en-GB')).toEqual([]);
    expect(changeChip(6, 5, false, 'en-GB')).toEqual([
      { label: '20% above last month', tone: 'good' },
    ]);
  });
});

describe('revenue card', () => {
  it('shows the server amounts, the changes and one bar per day, with the first day on the right in Arabic', async () => {
    mocks.apiRequest.mockResolvedValue(glance);
    const onOpenReport = vi.fn();
    const view = await render(
      <RevenueGlanceCard branchId="b1" isArabic onOpenReport={onOpenReport} />,
    );
    expect(mocks.apiRequest).toHaveBeenCalledWith(
      '/reports/revenue-glance?branchId=b1',
    );
    expect(view.textContent).toContain('37,790,700.00');
    expect(view.textContent).toContain('35.7%');
    expect(view.textContent).toContain('USD');
    const chips = Array.from(view.querySelectorAll('.dash-chip'));
    // A fall in revenue and a rise in expenses are both bad news; no chip where there is nothing to compare.
    expect(chips.map((chip) => chip.getAttribute('data-tone'))).toEqual([
      'bad',
      'bad',
    ]);
    expect(
      Array.from(view.querySelectorAll('.dash-figure-value'))
        .at(-1)
        ?.getAttribute('data-tone'),
    ).toBe('bad');
    const bars = Array.from(view.querySelectorAll('.dash-bar'));
    expect(bars).toHaveLength(3);
    expect(Number(bars[0]?.getAttribute('x'))).toBeGreaterThan(
      Number(bars[2]?.getAttribute('x')),
    );
    expect(bars.map((bar) => bar.getAttribute('height'))).toEqual([
      '40',
      '1',
      '20',
    ]);
    await act(async () => button(view, 'عرض التقرير الكامل').click());
    expect(onOpenReport).toHaveBeenCalledTimes(1);
  });

  it('says when it cannot load, and tries again', async () => {
    mocks.apiRequest
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValue(glance);
    const view = await render(
      <RevenueGlanceCard branchId="b1" isArabic onOpenReport={vi.fn()} />,
    );
    expect(view.querySelector('[role="alert"]')?.textContent).toContain(
      'تعذر تحميل الإيرادات.',
    );
    await act(async () => button(view, 'إعادة المحاولة').click());
    expect(view.textContent).toContain('37,790,700.00');
  });
});

describe('overdue bar', () => {
  const summary = {
    bannerEnabled: true,
    overdueCount: 3,
    overdueMembers: 2,
    overdueAmount: '540000.00',
    currency: 'SDG',
  };

  it('shows the count and amount, and a button only when there is a place to open', async () => {
    mocks.apiRequest.mockResolvedValue(summary);
    const onReview = vi.fn();
    const view = await render(
      <InstalmentsOverdueBanner isArabic locale="ar-EG" onReview={onReview} />,
    );
    expect(view.textContent).toContain('3 متأخر');
    expect(view.textContent).toContain('540,000.00 SDG');
    await act(async () => button(view, 'مراجعة الآن').click());
    expect(onReview).toHaveBeenCalledTimes(1);
    await act(async () =>
      root?.render(<InstalmentsOverdueBanner isArabic locale="ar-EG" />),
    );
    expect(view.querySelector('button')).toBeNull();
    expect(view.textContent).toContain('تظهر الأقساط في ملف كل عضو.');
  });

  it('stays hidden while the club has it off', async () => {
    mocks.apiRequest.mockResolvedValue({ ...summary, bannerEnabled: false });
    const view = await render(
      <InstalmentsOverdueBanner isArabic locale="ar-EG" />,
    );
    expect(view.textContent).toBe('');
  });
});

describe('coloured buttons and alerts panel', () => {
  it('offers only the buttons it was given', async () => {
    const onChoose = vi.fn();
    const view = await render(
      <DashboardShortcuts
        isArabic
        onChoose={onChoose}
        shown={['checkIn', 'addMember']}
      />,
    );
    expect(
      Array.from(view.querySelectorAll('button')).map((b) => b.textContent),
    ).toEqual(['إضافة عميل', 'تسجيل حضور']);
    await act(async () => button(view, 'تسجيل حضور').click());
    expect(onChoose).toHaveBeenCalledWith('checkIn');
  });

  const item = (
    key: string,
    kind: string,
    extra: Partial<NotificationItem> = {},
  ): NotificationItem => ({
    key,
    kind,
    category: 'subscriptions',
    branchId: 'b1',
    branchName: 'الخرطوم',
    at: '2026-12-24T08:00:00.000Z',
    read: false,
    ...extra,
  });
  const items = [
    item(
      'subscriptions.instalment_overdue:1:2026-12-20',
      'subscriptions.instalment_overdue',
      { memberId: 'm1', memberName: 'سارة' },
    ),
    item('subscriptions.ended:2:2026-12-22', 'subscriptions.ended', {
      memberId: 'm2',
      memberName: 'خالد',
    }),
    item('leaves', 'leaves.request_pending', { count: 2 }),
  ];

  it('sorts alerts into tabs and keeps to the branch on screen', () => {
    expect(
      items.filter((i) => inAlertsTab(i, 'pending')).map((i) => i.kind),
    ).toEqual(['leaves.request_pending']);
    expect(
      items.filter((i) => inAlertsTab(i, 'renewals')).map((i) => i.kind),
    ).toEqual(['subscriptions.ended']);
    expect(
      items.filter((i) => inAlertsTab(i, 'instalments')).map((i) => i.kind),
    ).toEqual(['subscriptions.instalment_overdue']);
    expect(
      branchAlerts(
        [
          ...items,
          item('other', 'stock.low', { branchId: 'b2' }),
          item('club', 'whatsapp.messages_failed', { branchId: null }),
        ],
        'b1',
      ).map((i) => i.key),
    ).not.toContain('other');
  });

  it('opens the screen where the work is done, and says so when a tab is empty', async () => {
    const onOpen = vi.fn();
    const onTab = vi.fn();
    const view = await render(
      <DashboardAlertsPanel
        isArabic
        items={items}
        logo={null}
        onOpen={onOpen}
        onTab={onTab}
        tab="instalments"
      />,
    );
    expect(view.querySelectorAll('li')).toHaveLength(1);
    expect(view.textContent).toContain('سارة: قسط متأخر');
    await act(async () => button(view, 'عرض ملف العميل').click());
    expect(onOpen).toHaveBeenCalledWith('#/members/m1');
    await act(async () => button(view, 'معلّق').click());
    expect(onTab).toHaveBeenCalledWith('pending');
    await act(async () =>
      root?.render(
        <DashboardAlertsPanel
          isArabic
          items={[]}
          logo={null}
          onOpen={onOpen}
          onTab={onTab}
          tab="all"
        />,
      ),
    );
    expect(view.textContent).toContain('لا توجد تنبيهات هنا');
  });
});

describe('bright dashboard colours', () => {
  const cssPath = ['src/features/dashboard/dashboardBright.css', 'frontend/src/features/dashboard/dashboardBright.css']
    .map((relative) => resolve(process.cwd(), relative))
    .find((path) => existsSync(path));
  const css = cssPath ? readFileSync(cssPath, 'utf8') : '';
  const white = (hex: string) => contrastRatio(hex, '#ffffff');
  const rule = (needle: string) => css.split('\n').find((line) => line.includes(needle)) ?? '';
  const hexes = (text: string) => text.match(/#[0-9a-f]{6}\b/g) ?? [];

  it('keeps white drawings and large button words readable on every section and button colour', () => {
    const colours = [...css.matchAll(/--(?:acc-\w+|item-accent|shortcut(?:-deep)?): (#[0-9a-f]{6});/g)].map((match) => match[1] ?? '');
    expect(colours.length).toBeGreaterThan(20);
    for (const colour of colours) expect(white(colour), colour).toBeGreaterThanOrEqual(3);
  });

  it('keeps small white words readable on the welcome card, the overdue bar and the panel head', () => {
    const surfaces = [rule('background: linear-gradient(115deg'), rule('.dash-overdue { background'), rule('.dash-alerts-head { background')];
    for (const surface of surfaces) {
      expect(hexes(surface).length).toBeGreaterThanOrEqual(3);
      for (const colour of hexes(surface)) expect(white(colour), colour).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('changes nothing outside the liquid glass style or while the club turns bright colours off', () => {
    const selectors = css.replace(/\/\*[\s\S]*?\*\//g, '').match(/^[^{}\n]*\.dash-look[^{]*(?=\{)/gm) ?? [];
    expect(selectors.length).toBeGreaterThan(20);
    for (const selector of selectors) expect(selector).toMatch(/\[data-accent-mode="liquid"\].*\.dash-look\[data-bright\]/);
  });
});
