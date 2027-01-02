// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {},
  apiRequest: mocks.apiRequest,
}));

import WhatsappSettingsPage from './WhatsappSettingsPage';
import WhatsappTemplatesPage from './WhatsappTemplatesPage';

const placeholders = [
  { key: 'name', labelAr: 'الاسم', labelEn: 'Name', sample: 'أحمد', categories: ['WELCOME', 'GENERAL', 'RENEWAL_REMINDER'] },
  { key: 'gym_name', labelAr: 'النادي', labelEn: 'Gym', sample: 'ARIMAS GYM', categories: ['WELCOME', 'GENERAL', 'RENEWAL_REMINDER'] },
  { key: 'end_date', labelAr: 'النهاية', labelEn: 'End date', sample: '2027-01-14', categories: ['GENERAL', 'RENEWAL_REMINDER'] },
];

const template = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'رسالة ترحيبية',
  category: 'WELCOME',
  body: 'مرحباً {name} في {gym_name}',
  defaultKey: 'welcome',
  providerTemplateName: null,
  language: 'ar',
  mediaType: 'NONE',
  headerVariables: [],
  bodyVariables: [],
  characterCount: 24,
  archivedAt: null,
  createdAt: '2026-12-15T12:00:00.000Z',
  updatedAt: '2026-12-15T12:00:00.000Z',
};

const dailySummary = {
  enabled: false, hour: 9, timezone: 'Africa/Khartoum', day: '2026-12-14', preview: 'ملخص ARIMAS GYM ليوم 2026-12-14',
  recipients: [], sentLast30Days: 0, waiting: 0,
};

function setValue(element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

describe('WhatsApp pages (WA-001)', () => {
  let root: Root;

  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    root = createRoot(document.getElementById('root')!);
    mocks.apiRequest.mockReset();
  });

  afterEach(() => {
    act(() => root.unmount());
  });

  it('lists templates and previews a new one with sample values, warning on a provider mismatch', async () => {
    mocks.apiRequest.mockImplementation(async (path: string) => {
      if (path.startsWith('/whatsapp/templates/placeholders')) return placeholders;
      if (path.startsWith('/whatsapp/templates')) return { items: [template], total: 1 };
      throw new Error(`Unexpected API request: ${path}`);
    });
    await act(async () => root.render(<WhatsappTemplatesPage isArabic />));
    await flush();

    expect(document.body.textContent).toContain('رسالة ترحيبية');
    expect(document.body.textContent).toContain('افتراضي');

    const newButton = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('قالب جديد'))!;
    await act(async () => newButton.click());

    const select = document.querySelector('select') as HTMLSelectElement;
    await act(async () => setValue(select, 'RENEWAL_REMINDER'));
    const body = document.querySelector('textarea') as HTMLTextAreaElement;
    await act(async () => setValue(body, 'مرحباً {name}، ينتهي اشتراكك {end_date}'));

    expect(document.querySelector('[data-testid="whatsapp-preview"]')?.textContent).toBe('مرحباً أحمد، ينتهي اشتراكك 2027-01-14');

    const providerName = document.querySelector('input[placeholder="membership_welcome"]') as HTMLInputElement;
    await act(async () => setValue(providerName, 'membership_renewal'));
    const bodyVars = document.querySelector('input[placeholder="name, package, end_date"]') as HTMLInputElement;
    await act(async () => setValue(bodyVars, 'name'));
    expect(document.body.textContent).toContain('لا تطابق المتغيرات المكتوبة في الرسالة');
    const save = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('حفظ القالب')) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
  });

  it('shows the token status without any field for it, and saves only identifiers', async () => {
    const settings = {
      provider: 'META_CLOUD_API', defaultCountryCode: '249', phoneNumberId: null, businessAccountId: null, displayPhoneNumber: null,
      timezone: 'Africa/Khartoum', quietStartHour: 22, quietEndHour: 8, minGapSeconds: 20, maxGapSeconds: 60,
      accessTokenConfigured: false, status: 'NOT_CONFIGURED', sendingAvailable: false, updatedAt: null,
    };
    mocks.apiRequest.mockImplementation(async (path: string, options?: { method?: string; body?: Record<string, unknown> }) => {
      if (path === '/whatsapp/settings' && options?.method === 'PUT') return { ...settings, ...options.body, updatedAt: '2026-12-15T12:00:00.000Z' };
      if (path === '/whatsapp/settings') return settings;
      if (path === '/whatsapp/automations') return [];
      if (path === '/whatsapp/daily-summary') return dailySummary;
      if (path === '/whatsapp/inbox/settings') return { enabled: false, retentionDays: 90, replyMinutes: 60, conversations: 0 };
      if (path === '/whatsapp/templates') return { items: [], total: 0 };
      throw new Error(`Unexpected API request: ${path}`);
    });
    await act(async () => root.render(<WhatsappSettingsPage isArabic />));
    await flush();

    expect(document.querySelector('[data-testid="whatsapp-status"]')?.textContent).toContain('غير مكتمل');
    expect(document.body.textContent).toContain('WHATSAPP_CLOUD_ACCESS_TOKEN');
    expect(document.querySelector('input[type="password"]')).toBeNull();
    // Without the numbers permission there are no counts, no auto-send card and no shortcuts.
    expect(document.querySelector('[data-testid="whatsapp-stats"]')).toBeNull();
    expect(document.querySelector('[data-testid="whatsapp-auto-send"]')).toBeNull();
    expect(document.querySelector('[data-testid="whatsapp-hub"] a')).toBeNull();
    expect(document.querySelector('[data-testid="whatsapp-automations-section"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="whatsapp-daily-summary"]')).not.toBeNull();
    const country = document.querySelector('select[name="defaultCountryCode"]') as HTMLSelectElement;
    expect(country.value).toBe('249');

    const phoneNumberId = document.querySelector('input[name="phoneNumberId"]') as HTMLInputElement;
    await act(async () => setValue(phoneNumberId, '106540352242922'));
    const form = document.querySelector('form')!;
    await act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await flush();

    const put = mocks.apiRequest.mock.calls.find(([, options]) => (options as { method?: string } | undefined)?.method === 'PUT');
    expect(put?.[1]).toEqual({
      method: 'PUT',
      body: {
        defaultCountryCode: '249', phoneNumberId: '106540352242922', businessAccountId: null, displayPhoneNumber: null,
        timezone: 'Africa/Khartoum', quietStartHour: 22, quietEndHour: 8, minGapSeconds: 20, maxGapSeconds: 60,
        expiryReminderDays: 3, winBackDays: 7, inactiveDays: 14, automationHour: 10,
      },
    });
    expect(document.body.textContent).toContain('تم حفظ الإعدادات.');
  });

  it('shows the number counts and shortcuts, and moves automatic sending to another number on save', async () => {
    const settings = {
      provider: 'META_CLOUD_API', defaultCountryCode: '999', phoneNumberId: null, businessAccountId: null, displayPhoneNumber: null,
      timezone: 'Africa/Khartoum', quietStartHour: 22, quietEndHour: 8, minGapSeconds: 20, maxGapSeconds: 60,
      accessTokenConfigured: false, status: 'NOT_CONFIGURED', sendingAvailable: false, updatedAt: null,
    };
    const base = { provider: 'WEB_QR', dailyLimit: 30, lastConnectedAt: null, lastDisconnectReason: null, createdAt: '2026-12-15T12:00:00.000Z', updatedAt: '2026-12-15T12:00:00.000Z', sentToday: 0 };
    const front = { ...base, id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', label: 'الاستقبال', phoneNumber: '+249912000001', status: 'CONNECTED', isAutoSend: true };
    const sales = { ...base, id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', label: 'المبيعات', phoneNumber: null, status: 'NOT_LINKED', isAutoSend: false };
    let autoSendId = front.id;
    const list = () => ({
      linkingAvailable: false, linkingUnavailableReason: null,
      summary: { total: 2, connected: 1, disconnected: 0, notLinked: 1, capacityToday: 30, sentToday: 4, heldMessages: 2 },
      items: [front, sales].map((account) => ({ ...account, isAutoSend: account.id === autoSendId })),
    });
    mocks.apiRequest.mockImplementation(async (path: string, options?: { method?: string; body?: Record<string, unknown> }) => {
      if (path === '/whatsapp/settings' && options?.method === 'PUT') return { ...settings, ...options.body };
      if (path === '/whatsapp/settings') return settings;
      if (path === '/whatsapp/accounts') return list();
      if (path.startsWith('/whatsapp/accounts/') && options?.method === 'PATCH') {
        const id = path.split('/').pop()!;
        if (options.body?.isAutoSend === true) autoSendId = id;
        else if (autoSendId === id) autoSendId = '';
        return list().items.find((account) => account.id === id);
      }
      if (path === '/whatsapp/automations') return [];
      if (path === '/whatsapp/daily-summary') return dailySummary;
      if (path === '/whatsapp/inbox/settings') return { enabled: false, retentionDays: 90, replyMinutes: 60, conversations: 0 };
      if (path === '/whatsapp/templates') return { items: [], total: 0 };
      throw new Error(`Unexpected API request: ${path}`);
    });
    await act(async () => root.render(<WhatsappSettingsPage canManageAccounts canManageMessages canManageTemplates isArabic />));
    await flush();

    const stats = document.querySelector('[data-testid="whatsapp-stats"]')!.textContent;
    expect(stats).toContain('متصل');
    expect(stats).toContain('رسائل محجوزة');
    expect(document.querySelector('[data-testid="whatsapp-hub"]')?.textContent).toContain('2 رقم');
    const links = [...document.querySelectorAll('[data-testid="whatsapp-hub"] a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['#/marketing/whatsapp/messages', '#/marketing/whatsapp/templates', '#/marketing/whatsapp/accounts']);
    // A saved code that is not in the list stays selected.
    expect((document.querySelector('select[name="defaultCountryCode"]') as HTMLSelectElement).value).toBe('999');

    const autoSend = document.querySelector('select[name="autoSendAccount"]') as HTMLSelectElement;
    expect(autoSend.value).toBe(front.id);
    await act(async () => setValue(autoSend, sales.id));
    const form = document.querySelector('form')!;
    await act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await flush();

    const patches = mocks.apiRequest.mock.calls.filter(([, options]) => (options as { method?: string } | undefined)?.method === 'PATCH');
    expect(patches.map(([path, options]) => [path, (options as { body: unknown }).body])).toEqual([
      [`/whatsapp/accounts/${front.id}`, { isAutoSend: false }],
      [`/whatsapp/accounts/${sales.id}`, { isAutoSend: true }],
    ]);
    expect((document.querySelector('select[name="autoSendAccount"]') as HTMLSelectElement).value).toBe(sales.id);
    expect(document.body.textContent).toContain('تم حفظ الإعدادات.');
  });
});
