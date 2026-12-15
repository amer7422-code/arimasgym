// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {},
  apiRequest: mocks.apiRequest,
}));

import WhatsappAutomationsPage from './WhatsappAutomationsPage';

const welcome = {
  trigger: 'MEMBER_CREATED',
  kind: 'EVENT',
  supportsMemberCode: true,
  attachMemberCode: false,
  eventType: 'member.created',
  category: 'WELCOME',
  enabled: false,
  enabledAt: null,
  delayMinutes: 10,
  templateId: null,
  templateName: null,
  templateArchived: false,
  sentLast30Days: 0,
  waiting: 0,
  updatedAt: null,
};

const payment = {
  trigger: 'SUBSCRIPTION_SOLD',
  kind: 'EVENT',
  eventType: 'membership.subscription.sold',
  category: 'PAYMENT_CONFIRMATION',
  enabled: false,
  enabledAt: null,
  delayMinutes: 10,
  templateId: null,
  templateName: null,
  templateArchived: true,
  sentLast30Days: 12,
  waiting: 3,
  updatedAt: null,
};

const expiring = {
  trigger: 'SUBSCRIPTION_EXPIRING',
  kind: 'SCHEDULE',
  eventType: null,
  category: 'RENEWAL_REMINDER',
  enabled: false,
  enabledAt: null,
  delayMinutes: 10,
  templateId: null,
  templateName: null,
  templateArchived: false,
  sentLast30Days: 0,
  waiting: 0,
  updatedAt: null,
};

const templates = [
  { id: '11111111-1111-4111-8111-111111111111', name: 'ترحيب', category: 'WELCOME', archivedAt: null },
  { id: '22222222-2222-4222-8222-222222222222', name: 'ترحيب قديم', category: 'WELCOME', archivedAt: '2026-12-01T00:00:00.000Z' },
  { id: '33333333-3333-4333-8333-333333333333', name: 'تذكير', category: 'RENEWAL_REMINDER', archivedAt: null },
];

function setValue(element: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}

const LIVE_WELCOME_ID = '11111111-1111-4111-8111-111111111111';

function cardAt(index: number): HTMLElement {
  const card = document.querySelectorAll<HTMLElement>('[data-testid="whatsapp-automation"]')[index];
  if (!card) throw new Error(`no automation card at ${index}`);
  return card;
}

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

describe('WhatsApp automations page (WA-004)', () => {
  let root: Root;

  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    root = createRoot(document.getElementById('root')!);
    mocks.apiRequest.mockReset();
  });

  afterEach(() => {
    act(() => root.unmount());
  });

  it('lists both automations off, offers only live templates of the right kind, and turns one on', async () => {
    mocks.apiRequest.mockImplementation((path: string, options?: { method?: string; body?: Record<string, unknown> }) => {
      if (path === '/whatsapp/automations') return Promise.resolve([welcome, payment, expiring]);
      if (path === '/whatsapp/templates') return Promise.resolve({ items: templates });
      if (path === '/whatsapp/automations/MEMBER_CREATED' && options?.method === 'PUT') {
        return Promise.resolve({ ...welcome, ...options.body, enabledAt: '2026-12-15T18:00:00.000Z', templateName: 'ترحيب' });
      }
      return Promise.reject(new Error(`unexpected ${path}`));
    });

    act(() => root.render(<WhatsappAutomationsPage isArabic />));
    await flush();

    expect(document.querySelectorAll('[data-testid="whatsapp-automation"]')).toHaveLength(3);
    const cards = [cardAt(0), cardAt(1), cardAt(2)] as const;
    expect(cards[0].textContent).toContain('ترحيب العضو الجديد');
    expect(cards[0].textContent).toContain('مطفأة');
    expect(cards[1].textContent).toContain('مؤرشف');
    expect(cards[1].textContent).toContain('لا يوجد قالب من هذا النوع');
    expect(cards[1].querySelector('[data-testid="whatsapp-automation-stats"]')?.textContent).toContain('12');
    // A scheduled automation has no delay: it is prepared at the hour in WhatsApp settings.
    expect(cards[2].textContent).toContain('تذكير قبل انتهاء الاشتراك');
    expect(cards[2].querySelector('input[type="number"]')).toBeNull();

    const select = cards[0].querySelector('select') as HTMLSelectElement;
    const optionNames = [...select.options].map((option) => option.textContent);
    expect(optionNames).toEqual(['اختر قالباً', 'ترحيب']);

    const turnOn = [...cards[0].querySelectorAll('button')].find((b) => b.textContent?.includes('تفعيل')) as HTMLButtonElement;
    expect(turnOn.disabled).toBe(true);

    act(() => setValue(select, LIVE_WELCOME_ID));
    act(() => setValue(cards[0].querySelector('input') as HTMLInputElement, '30'));
    expect(turnOn.disabled).toBe(false);
    // Only the welcome offers the member's barcode image.
    expect(cards[1].querySelector('[data-testid="whatsapp-member-code"]')).toBeNull();
    const memberCode = cards[0].querySelector('input[name="attachMemberCode"]') as HTMLInputElement;
    expect(memberCode.checked).toBe(false);
    act(() => memberCode.click());

    await act(async () => { turnOn.click(); });
    await flush();

    expect(mocks.apiRequest).toHaveBeenCalledWith('/whatsapp/automations/MEMBER_CREATED', {
      method: 'PUT',
      body: { enabled: true, templateId: LIVE_WELCOME_ID, delayMinutes: 30, attachMemberCode: true },
    });
    const updated = cardAt(0);
    expect(updated.textContent).toContain('مفعّلة');
    expect(updated.textContent).toContain('إيقاف');
  });

  it('shows the server message when saving fails', async () => {
    const { ApiError } = await import('../../api/client');
    mocks.apiRequest.mockImplementation((path: string, options?: { method?: string }) => {
      if (path === '/whatsapp/automations') return Promise.resolve([{ ...welcome, templateId: LIVE_WELCOME_ID }]);
      if (path === '/whatsapp/templates') return Promise.resolve({ items: templates });
      if (options?.method === 'PUT') return Promise.reject(new ApiError('القالب غير موجود', 422));
      return Promise.reject(new Error(`unexpected ${path}`));
    });

    act(() => root.render(<WhatsappAutomationsPage isArabic={false} />));
    await flush();

    const save = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Save') as HTMLButtonElement;
    await act(async () => { save.click(); });
    await flush();

    expect(document.body.textContent).toContain('القالب غير موجود');
  });
});
