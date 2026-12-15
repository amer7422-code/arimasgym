// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {},
  apiRequest: mocks.apiRequest,
}));

import { WhatsappDailySummaryCard } from './WhatsappDailySummaryCard';

const owner = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const manager = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const summary = {
  enabled: false,
  hour: 9,
  timezone: 'Africa/Khartoum',
  day: '2026-12-14',
  preview: 'ملخص ARIMAS GYM ليوم 2026-12-14\n\nفرع الرئيسي:\n• أعضاء جدد: 2',
  recipients: [
    { userId: owner, fullName: 'عامر', roles: ['OWNER'], branchNames: [], allBranches: true, phoneEnding: '0001', selected: false },
    { userId: manager, fullName: 'سارة', roles: ['BRANCH_MANAGER'], branchNames: ['الرئيسي'], allBranches: false, phoneEnding: '0002', selected: false },
  ],
  sentLast30Days: 0,
  waiting: 0,
};

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

function setSelect(element: HTMLSelectElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('WhatsApp daily summary card (WA-007)', () => {
  let root: Root;

  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    root = createRoot(document.getElementById('root')!);
    mocks.apiRequest.mockReset();
  });

  afterEach(() => {
    act(() => root.unmount());
  });

  it('shows the preview and staff, asks for a recipient before turning on, then saves the choice', async () => {
    mocks.apiRequest.mockImplementation(async (path: string, options?: { method?: string; body?: { enabled: boolean; hour: number; userIds: string[] } }) => {
      if (path === '/whatsapp/daily-summary' && options?.method === 'PUT') {
        const body = options.body!;
        return {
          ...summary,
          enabled: body.enabled,
          hour: body.hour,
          recipients: summary.recipients.map((r) => ({ ...r, selected: body.userIds.includes(r.userId) })),
        };
      }
      if (path === '/whatsapp/daily-summary') return summary;
      throw new Error(`Unexpected API request: ${path}`);
    });
    await act(async () => root.render(<WhatsappDailySummaryCard isArabic />));
    await flush();

    const card = document.querySelector('[data-testid="whatsapp-daily-summary"]')!;
    expect(card.querySelector('[data-testid="whatsapp-daily-summary-preview"]')?.textContent).toContain('أعضاء جدد: 2');
    expect(card.textContent).toContain('المالك');
    expect(card.textContent).toContain('كل الفروع');
    expect(card.textContent).toContain('مدير الفرع');
    expect(card.textContent).toContain('…0002');

    const enabled = card.querySelector('[data-testid="whatsapp-daily-summary-enabled"]') as HTMLInputElement;
    const save = card.querySelector('[data-testid="whatsapp-daily-summary-save"]') as HTMLButtonElement;
    await act(async () => enabled.click());
    await act(async () => save.click());
    await flush();
    expect(card.textContent).toContain('اختر موظفاً واحداً على الأقل');
    expect(mocks.apiRequest.mock.calls.some(([, options]) => (options as { method?: string } | undefined)?.method === 'PUT')).toBe(false);

    await act(async () => (card.querySelector(`[data-testid="whatsapp-daily-summary-recipient-${manager}"]`) as HTMLInputElement).click());
    await act(async () => setSelect(card.querySelector('[data-testid="whatsapp-daily-summary-hour"]') as HTMLSelectElement, '10'));
    await act(async () => save.click());
    await flush();

    const put = mocks.apiRequest.mock.calls.find(([, options]) => (options as { method?: string } | undefined)?.method === 'PUT');
    expect(put?.[1]).toEqual({ method: 'PUT', body: { enabled: true, hour: 10, userIds: [manager] } });
    expect(card.textContent).toContain('حُفظ الملخص اليومي.');
    expect((card.querySelector(`[data-testid="whatsapp-daily-summary-recipient-${manager}"]`) as HTMLInputElement).checked).toBe(true);
    expect((card.querySelector(`[data-testid="whatsapp-daily-summary-recipient-${owner}"]`) as HTMLInputElement).checked).toBe(false);
  });
});
